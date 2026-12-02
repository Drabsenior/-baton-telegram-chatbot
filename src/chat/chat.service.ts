import { BadRequestException, Inject, Injectable, Logger, NotFoundException, OnApplicationBootstrap } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Observable, concat, from } from 'rxjs';
import { BusinessesService } from '../business/businesses.service';
import { Matcher, UnknownQuestionError } from '../matcher/matcher';
import { smallTalk } from '../matcher/smalltalk';
import { normalize, tokenize } from '../matcher/text';
import { HandoffReason, OTHER, Option, Reply } from '../matcher/types';
import { CLOCK, MATCHER } from '../tokens';
import type { Clock } from '../tokens';
import { ChatHub } from './chat.hub';
import { ChatEvent, Conversation, Draft } from './types';

/** A question the bot couldn't answer, for the owner to answer later. */
export interface Unanswered {
  businessId: string;
  conversationId: string;
  text: string;
  reason: HandoffReason;
  questionId?: string;
  at: string;
}

/**
 * What a visitor's message gets back: the bot's reply, `waiting` while a person handles the chat,
 * or `quiet` when there's nothing more to say (another goodbye after the bot said its own).
 */
export interface SendResult {
  reply?: Reply;
  waiting?: boolean;
  quiet?: boolean;
}

const UNANSWERED: HandoffReason[] = ['no_answer_yet', 'unknown_item', 'no_match'];
const MAX_CONVERSATIONS = 5000;
const MAX_EVENTS = 500;
/** After a hand back, the assistant answers at most this many of the client's waiting questions. */
const MAX_CATCH_UP = 3;

/** Chats, in memory for now. Persistence comes later in this stage. */
@Injectable()
export class ChatService implements OnApplicationBootstrap {
  private readonly logger = new Logger(ChatService.name);
  private readonly conversations = new Map<string, Conversation>();
  private readonly unanswered: Unanswered[] = [];

  // Explicit tokens: Nest wiring that doesn't depend on compiler type metadata.
  constructor(
    @Inject(BusinessesService) private readonly businesses: BusinessesService,
    @Inject(MATCHER) private readonly matcher: Matcher,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(ChatHub) private readonly hub: ChatHub,
  ) {}

  /** Builds each business's knowledge in the background, so the first chat is quick. */
  onApplicationBootstrap(): void {
    for (const b of this.businesses.all()) {
      this.matcher.knowledge(b).catch((e: Error) => this.logger.warn(`Couldn't prepare ${b.id}: ${e.message}`));
    }
  }

  // ── Visitor side ──────────────────────────────────────────────────────────

  async start(businessId: string): Promise<{ conversationId: string; reply: Reply }> {
    const business = this.businesses.get(businessId);
    const conversation: Conversation = {
      id: randomUUID(),
      businessId,
      startedAt: this.clock.now().toISOString(),
      mode: 'auto',
      state: {},
      events: [],
    };
    this.conversations.set(conversation.id, conversation);
    if (this.conversations.size > MAX_CONVERSATIONS) {
      this.conversations.delete(this.conversations.keys().next().value!);
    }
    const reply = await this.matcher.greet(business);
    this.push(conversation, { from: 'bot', text: reply.text, options: reply.options });
    return { conversationId: conversation.id, reply };
  }

  async send(businessId: string, conversationId: string, text: string, debug = false): Promise<SendResult> {
    const business = this.businesses.get(businessId);
    const c = this.find(businessId, conversationId);
    this.push(c, { from: 'visitor', text });

    if (c.mode === 'human') {
      this.hub.emit({ type: 'visitor', conversation: c, text });
      return { waiting: true };
    }
    const reply = await this.matcher.reply(business, c.state, text, this.clock.now());
    if (c.mode === 'copilot' && reply.type !== 'none') {
      this.draft(c, text, reply);
      return { waiting: true };
    }
    this.answer(c, text, reply, false);
    return reply.type === 'none' ? { quiet: true } : { reply: this.out(reply, debug) };
  }

  /** A tapped button: a "Did you mean" choice or a suggested question. */
  async choose(businessId: string, conversationId: string, questionId: string): Promise<SendResult> {
    const business = this.businesses.get(businessId);
    const c = this.find(businessId, conversationId);
    const label = this.labelFor(c, questionId);
    this.push(c, { from: 'visitor', text: label });

    if (c.mode === 'human') {
      this.hub.emit({ type: 'visitor', conversation: c, text: label });
      return { waiting: true };
    }
    const asked = c.state.pending?.text;
    let reply: Reply;
    try {
      reply = await this.matcher.choose(business, c.state, questionId, this.clock.now());
    } catch (e) {
      if (e instanceof UnknownQuestionError) throw new BadRequestException(e.message);
      throw e;
    }
    if (c.mode === 'copilot') {
      this.draft(c, label, reply);
      return { waiting: true };
    }
    this.answer(c, questionId === OTHER && asked ? asked : label, reply, true);
    return { reply: this.out(reply, false) };
  }

  /** Events after `after`, for widgets that poll. */
  events(businessId: string, conversationId: string, after = 0): ChatEvent[] {
    return this.find(businessId, conversationId).events.filter((e) => e.id > after);
  }

  /** Past events after `after`, then live ones: what a widget's stream sends. */
  stream(businessId: string, conversationId: string, after = 0): Observable<ChatEvent> {
    const past = this.events(businessId, conversationId, after);
    return concat(from(past), this.hub.visitor$(conversationId));
  }

  unansweredFor(businessId: string): Unanswered[] {
    this.businesses.get(businessId);
    return this.unanswered.filter((u) => u.businessId === businessId);
  }

  // ── Owner side (from Telegram) ────────────────────────────────────────────

  conversation(conversationId: string): Conversation | undefined {
    return this.conversations.get(conversationId);
  }

  takeOver(conversationId: string, by: string): void {
    const c = this.require(conversationId);
    if (c.mode === 'human') return;
    this.dropDraft(c, 'skipped');
    c.mode = 'human';
    c.agent = by;
    this.push(c, { from: 'system', text: `${by} joined the chat 👋` });
    this.hub.emit({ type: 'mode', conversation: c, mode: 'human', by });
  }

  /** Gives the chat back to the bot, which then answers what the visitor asked meanwhile. */
  async handBack(conversationId: string, by: string): Promise<void> {
    const c = this.require(conversationId);
    if (c.mode === 'auto') return;
    this.dropDraft(c, 'skipped');
    const unreplied = this.unreplied(c);
    const was = c.mode;
    c.mode = 'auto';
    if (was === 'human') this.push(c, { from: 'system', text: `${c.agent ?? by} left the chat. The assistant is back.` });
    c.agent = undefined;
    this.hub.emit({ type: 'mode', conversation: c, mode: 'auto', by });
    await this.catchUp(c, unreplied);
  }

  copilot(conversationId: string, by: string): void {
    const c = this.require(conversationId);
    if (c.mode === 'copilot') return;
    c.mode = 'copilot';
    this.hub.emit({ type: 'mode', conversation: c, mode: 'copilot', by });
  }

  /** A person's own reply. Typing while the bot is in charge takes over; in copilot it replaces the draft. */
  ownerSays(conversationId: string, by: string, text: string): void {
    const c = this.require(conversationId);
    if (c.mode === 'auto') this.takeOver(conversationId, by);
    if (c.mode === 'copilot') this.dropDraft(c, 'replaced');
    this.push(c, { from: 'owner', name: by, text });
  }

  /** Sends the bot's draft as written. False if it's no longer the current draft. */
  sendDraft(conversationId: string, draftId: string): boolean {
    const c = this.require(conversationId);
    const d = c.draft;
    if (!d || d.id !== draftId) return false;
    c.draft = undefined;
    this.push(c, { from: 'bot', text: d.text, options: d.options });
    this.hub.emit({ type: 'draft_done', conversation: c, draft: d, outcome: 'sent' });
    return true;
  }

  skipDraft(conversationId: string, draftId: string): boolean {
    const c = this.require(conversationId);
    if (c.draft?.id !== draftId) return false;
    this.dropDraft(c, 'skipped');
    return true;
  }

  // ── Internals ─────────────────────────────────────────────────────────────

  /** `late`: answering a message the person in charge already saw, after they handed back. */
  private answer(c: Conversation, asked: string, reply: Reply, tapped: boolean, late = false): void {
    if (reply.type !== 'none') this.push(c, { from: 'bot', text: reply.text, options: reply.options });
    if (reply.handoff && UNANSWERED.includes(reply.handoff)) {
      this.unanswered.push({
        businessId: c.businessId,
        conversationId: c.id,
        text: asked,
        reason: reply.handoff,
        questionId: reply.questionId,
        at: this.clock.now().toISOString(),
      });
    }
    this.hub.emit({ type: 'exchange', conversation: c, visitor: asked, reply, tapped, late });
  }

  /** The visitor's messages since anyone last answered them, oldest first. */
  private unreplied(c: Conversation): string[] {
    const out: string[] = [];
    for (let i = c.events.length - 1; i >= 0 && c.events[i].from === 'visitor'; i--) out.unshift(c.events[i].text);
    return out;
  }

  /**
   * After a hand back, the bot answers the questions the visitor asked meanwhile. Thanks, goodbyes
   * and greetings were meant for the person, so the bot leaves them be (and won't say goodbye twice).
   */
  private async catchUp(c: Conversation, messages: string[]): Promise<void> {
    const business = this.businesses.get(c.businessId);
    for (const text of messages.slice(-MAX_CATCH_UP)) {
      if (c.mode !== 'auto') return; // someone took over again meanwhile
      const kind = smallTalk(tokenize(normalize(text))).kind;
      if (kind) {
        if (kind === 'bye') c.state.closing = 'done';
        else if ((kind === 'thanks' || kind === 'ack') && c.state.closing !== 'done') c.state.closing = 'asked';
        continue;
      }
      const reply = await this.matcher.reply(business, c.state, text, this.clock.now());
      this.answer(c, text, reply, false, true);
    }
  }

  private draft(c: Conversation, answering: string, reply: Reply): void {
    this.dropDraft(c, 'replaced');
    const draft: Draft = {
      id: randomUUID().slice(0, 8),
      text: reply.text,
      options: reply.options,
      answering,
      handoff: reply.handoff,
    };
    c.draft = draft;
    this.hub.emit({ type: 'draft', conversation: c, draft });
  }

  private dropDraft(c: Conversation, outcome: 'skipped' | 'replaced'): void {
    const d = c.draft;
    if (!d) return;
    c.draft = undefined;
    this.hub.emit({ type: 'draft_done', conversation: c, draft: d, outcome });
  }

  /** The label of a button the visitor tapped, from the last buttons they were shown. */
  private labelFor(c: Conversation, questionId: string): string {
    for (let i = c.events.length - 1; i >= 0; i--) {
      const found = c.events[i].options?.find((o: Option) => o.questionId === questionId);
      if (found) return found.label;
    }
    return questionId;
  }

  private push(c: Conversation, e: Omit<ChatEvent, 'id' | 'at'>): ChatEvent {
    const event: ChatEvent = { id: (c.events.at(-1)?.id ?? 0) + 1, at: this.clock.now().toISOString(), ...e };
    c.events.push(event);
    if (c.events.length > MAX_EVENTS) c.events.shift();
    this.hub.publish(c.id, event);
    return event;
  }

  private find(businessId: string, conversationId: string): Conversation {
    const c = this.conversations.get(conversationId);
    if (!c || c.businessId !== businessId) throw new NotFoundException('No such conversation.');
    return c;
  }

  private require(conversationId: string): Conversation {
    const c = this.conversations.get(conversationId);
    if (!c) throw new NotFoundException('No such conversation.');
    return c;
  }

  private out(reply: Reply, debug: boolean): Reply {
    if (debug) return reply;
    const { scores: _scores, novelty: _novelty, ...rest } = reply;
    return rest;
  }
}
