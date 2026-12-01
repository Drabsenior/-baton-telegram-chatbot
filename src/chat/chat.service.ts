import { BadRequestException, Inject, Injectable, Logger, NotFoundException, OnApplicationBootstrap } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { BusinessesService } from '../business/businesses.service';
import { Matcher, UnknownQuestionError } from '../matcher/matcher';
import { ConversationState, HandoffReason, OTHER, Reply } from '../matcher/types';
import { CLOCK, MATCHER } from '../tokens';
import type { Clock } from '../tokens';

export interface ChatMessage {
  from: 'visitor' | 'bot';
  text: string;
  at: string;
}

export interface Conversation {
  id: string;
  businessId: string;
  startedAt: string;
  state: ConversationState;
  messages: ChatMessage[];
}

/** A question the bot couldn't answer, for the owner to answer later. */
export interface Unanswered {
  businessId: string;
  conversationId: string;
  text: string;
  reason: HandoffReason;
  questionId?: string;
  at: string;
}

const UNANSWERED: HandoffReason[] = ['no_answer_yet', 'unknown_item', 'no_match'];

/** Chats in memory. Telegram, storage and takeover come in the next stage. */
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
  ) {}

  /** Builds each business's knowledge in the background, so the first chat is quick. */
  onApplicationBootstrap(): void {
    for (const b of this.businesses.all()) {
      this.matcher.knowledge(b).catch((e: Error) => this.logger.warn(`Couldn't prepare ${b.id}: ${e.message}`));
    }
  }

  async start(businessId: string): Promise<{ conversationId: string; reply: Reply }> {
    const business = this.businesses.get(businessId);
    const conversation: Conversation = {
      id: randomUUID(),
      businessId,
      startedAt: this.clock.now().toISOString(),
      state: {},
      messages: [],
    };
    this.conversations.set(conversation.id, conversation);
    const reply = await this.matcher.greet(business);
    this.say(conversation, 'bot', reply.text);
    return { conversationId: conversation.id, reply };
  }

  async send(businessId: string, conversationId: string, text: string, debug = false): Promise<Reply> {
    const business = this.businesses.get(businessId);
    const conversation = this.find(businessId, conversationId);
    this.say(conversation, 'visitor', text);
    const reply = await this.matcher.reply(business, conversation.state, text, this.clock.now());
    this.track(conversation, text, reply);
    return this.out(reply, debug);
  }

  async choose(businessId: string, conversationId: string, questionId: string): Promise<Reply> {
    const business = this.businesses.get(businessId);
    const conversation = this.find(businessId, conversationId);
    const asked = conversation.state.pending?.text;
    try {
      const reply = await this.matcher.choose(business, conversation.state, questionId, this.clock.now());
      if (questionId === OTHER && asked) this.track(conversation, asked, reply);
      else if (asked || reply.handoff) this.track(conversation, asked ?? questionId, reply);
      else this.say(conversation, 'bot', reply.text);
      return this.out(reply, false);
    } catch (e) {
      if (e instanceof UnknownQuestionError) throw new BadRequestException(e.message);
      throw e;
    }
  }

  unansweredFor(businessId: string): Unanswered[] {
    this.businesses.get(businessId);
    return this.unanswered.filter((u) => u.businessId === businessId);
  }

  private find(businessId: string, conversationId: string): Conversation {
    const c = this.conversations.get(conversationId);
    if (!c || c.businessId !== businessId) throw new NotFoundException('No such conversation.');
    return c;
  }

  private say(c: Conversation, from: ChatMessage['from'], text: string): void {
    c.messages.push({ from, text, at: this.clock.now().toISOString() });
  }

  private track(c: Conversation, asked: string, reply: Reply): void {
    this.say(c, 'bot', reply.text);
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
  }

  private out(reply: Reply, debug: boolean): Reply {
    if (debug) return reply;
    const { scores: _scores, ...rest } = reply;
    return rest;
  }
}
