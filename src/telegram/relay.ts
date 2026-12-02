import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Subscription } from 'rxjs';
import { questionsFor } from '../bank';
import { BusinessesService } from '../business/businesses.service';
import { ChatHub } from '../chat/chat.hub';
import { ChatService } from '../chat/chat.service';
import { Conversation, HubEvent } from '../chat/types';
import { Teacher } from '../learn/teacher';
import { HandoffReason, Option, Reply } from '../matcher/types';
import type { Clock } from '../tokens';
import { CLOCK, TELEGRAM } from '../tokens';
import { card, shorten } from './format';
import { Teaching } from './teaching';
import { Button, Panel, SendOptions, TelegramApi, TgCallbackQuery, TgChat, TgMessage, TgUpdate, TgUser, html } from './types';

/** A website visitor, as the owner sees them in Telegram. */
interface Visitor {
  conversationId: string;
  businessId: string;
  chatId: number;
  label: string;
  /** When they last wrote, to know who a plain reply is meant for. */
  lastActive: number;
  /** The "you're chatting with…" note, edited when the chat goes back to the AI. */
  takeoverNote?: number;
}

/** A reply the owner typed while two visitors were active, waiting for "who is this for?". */
interface PendingReply {
  chatId: number;
  text: string;
  by: string;
  messageId: number;
}

const REASONS: Record<HandoffReason, string> = {
  asked_for_person: 'They asked for a person.',
  needs_person: 'This one needs a person.',
  no_answer_yet: "There's no saved answer for this yet.",
  unknown_item: "They asked about something that isn't on your list.",
  no_match: "The assistant didn't understand the question.",
};

/** How recently a visitor must have written for a plain reply to be meant for them. */
const ACTIVE_MS = 3 * 60_000;
/** How many sent messages to remember for swipe-replies. */
const MAX_REFS = 5000;
const SENT = '👌';

/** Two colors, so the client and the assistant read like two people even though one bot posts both. */
const CLIENT = '🟢';
const ASSISTANT = '🔵';

/** The two controls, kept in one place: a bar above the typing field. */
const TAKE_OVER = '🎯 Take over';
const HAND_BACK = `${ASSISTANT} Hand back`;
const PANEL: Panel = { buttons: [TAKE_OVER, HAND_BACK], placeholder: 'Type to reply to the client' };

const pickButtons = (clients: Visitor[], mode: 'human' | 'auto'): Button[][] => [
  clients.map((v) => ({ text: v.label, callback_data: `m:${mode}:${v.conversationId}` })),
];

/** The buttons the client was offered, in their own section under the answer. */
function optionsLine(options?: Option[]): string[] {
  return options?.length ? [`🔘 <i>Buttons shown:</i> ${options.map((o) => html(o.label)).join(' · ')}`] : [];
}

/**
 * Mirrors website chats into the owner's Telegram chat with the bot, as a conversation:
 * each visitor message and each AI answer is its own message, and the owner answers by
 * simply typing (or swiping to reply to a particular visitor).
 */
@Injectable()
export class TelegramRelay implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('Telegram');
  private readonly visitors = new Map<string, Visitor>();
  /** `chatId:messageId` → conversation, for everything posted about a visitor. */
  private readonly refs = new Map<string, string>();
  /** Per Telegram chat: the visitor the newest message was about. */
  private readonly lastVisitor = new Map<number, string>();
  private readonly counters = new Map<number, number>();
  private readonly pending = new Map<string, PendingReply>();
  private readonly queues = new Map<string, Promise<void>>();
  private subscription?: Subscription;
  private sweeper?: NodeJS.Timeout;
  private me?: Promise<TgUser>;
  /** Offers the owner's answers for saving once a chat is over. */
  private readonly teaching?: Teaching;

  constructor(
    @Inject(TELEGRAM) private readonly tg: TelegramApi | null,
    @Inject(ChatHub) private readonly hub: ChatHub,
    @Inject(ChatService) private readonly chat: ChatService,
    @Inject(BusinessesService) private readonly businesses: BusinessesService,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(Teacher) teacher: Teacher,
  ) {
    if (tg) this.teaching = new Teaching(tg, teacher, businesses, clock, this.logger);
  }

  onModuleInit(): void {
    if (!this.tg) return;
    this.subscription = this.hub.events$.subscribe((e) => this.enqueue(e.conversation.id, () => this.onChat(e)));
    // Chats you answered that have gone quiet count as over: time to offer your answers for saving.
    this.sweeper = setInterval(() => void this.sweep(), 60_000);
    this.sweeper.unref();
  }

  onModuleDestroy(): void {
    this.subscription?.unsubscribe();
    clearInterval(this.sweeper);
  }

  /** Offers the answers from chats that have gone quiet. */
  async sweep(): Promise<void> {
    this.enqueue('teaching', () => this.teaching!.sweep());
    await this.idle();
  }

  /** Resolves once everything queued so far has gone to Telegram. */
  async idle(): Promise<void> {
    for (;;) {
      const snapshot = [...this.queues.values()];
      await Promise.all(snapshot);
      const now = [...this.queues.values()];
      if (now.length === snapshot.length && now.every((p, i) => p === snapshot[i])) return;
    }
  }

  // ── Chats → Telegram ──────────────────────────────────────────────────────

  private enqueue(conversationId: string, task: () => Promise<void>): void {
    const next = (this.queues.get(conversationId) ?? Promise.resolve())
      .then(task)
      .catch((e: Error) => this.logger.warn(this.explain(e)));
    this.queues.set(conversationId, next);
  }

  private async onChat(e: HubEvent): Promise<void> {
    const c = e.conversation;
    const chatId = this.linkedChat(c.businessId);
    if (chatId === undefined) return;

    switch (e.type) {
      case 'exchange': {
        const v = this.visitorFor(c, chatId);
        if (e.late) {
          // You saw their message while you had the chat; now the assistant answers it.
          if (!e.reply.handoff) this.teaching!.settled(c.id, e.visitor);
          const to = `↩️ <i>Answering:</i> “${html(shorten(e.visitor))}”`;
          await this.post(v, card(`${ASSISTANT} <b>Assistant</b>`, e.reply.text, to, ...optionsLine(e.reply.options)), { silent: true });
        } else {
          this.teaching!.heard(v, e.visitor, e.reply);
          // While the assistant copes, the feed is quiet; a "needs you" below is what pings.
          await this.fromVisitor(v, e.visitor, { alert: false, tapped: e.tapped });
          // After its goodbye the assistant lets more goodbyes be, so there's no answer to show.
          if (e.reply.type === 'none') return;
          await this.post(v, card(`${ASSISTANT} <b>Assistant</b>`, e.reply.text, ...optionsLine(e.reply.options)), { silent: true });
        }
        if (e.reply.handoff) {
          // They got your own answer, but it's one you asked to hear about (a résumé request, say).
          const fyi = e.reply.via === 'owner';
          const head = `🔔 <b>${fyi ? 'Heads up' : 'Needs you'}</b> · ${v.label}`;
          const hint = fyi ? '<i>They have your answer. Type here if you want to say hi.</i>' : '<i>Just type here to answer them.</i>';
          await this.post(v, card(head, this.reason(c, e.reply), hint));
          this.logger.log(`${v.label} ${fyi ? 'asked' : 'needs you'}: "${shorten(e.visitor)}" (sent to Telegram)`);
        }
        return;
      }

      case 'visitor': {
        // A person has the chat: every message from the client should reach them.
        const v = this.visitorFor(c, chatId);
        this.teaching!.heard(v, e.text);
        await this.fromVisitor(v, e.text, { alert: true });
        return;
      }

      case 'mode': {
        const v = this.visitors.get(c.id);
        if (!v) return;
        if (e.mode === 'human') {
          const m = await this.post(
            v,
            `🎯 <b>${html(e.by)} is chatting with ${v.label}</b>\n\n<i>The assistant is paused for them. Tap ${HAND_BACK} when you're done.</i>`,
            { silent: true },
          );
          v.takeoverNote = m.message_id;
        } else if (e.mode === 'auto') {
          if (v.takeoverNote) {
            await this.tg!.editMessage(chatId, v.takeoverNote, `🎯 ${html(e.by)} chatted with ${v.label}.`).catch(() => undefined);
            v.takeoverNote = undefined;
          }
          await this.post(v, `${ASSISTANT} <b>${v.label} is back with the assistant</b>`, { silent: true });
        }
        return;
      }

      default:
        return; // Drafts: copilot isn't offered in Telegram.
    }
  }

  private visitorFor(c: Conversation, chatId: number): Visitor {
    let v = this.visitors.get(c.id);
    if (!v) {
      const n = (this.counters.get(chatId) ?? 0) + 1;
      this.counters.set(chatId, n);
      v = { conversationId: c.id, businessId: c.businessId, chatId, label: `Client ${n}`, lastActive: 0 };
      this.visitors.set(c.id, v);
    }
    return v;
  }

  /** A client's own words, always under their name. */
  private async fromVisitor(v: Visitor, text: string, options: { alert: boolean; tapped?: boolean }): Promise<void> {
    const isNew = v.lastActive === 0;
    v.lastActive = this.clock.now().getTime();
    const head = `${CLIENT} <b>${v.label}</b>${isNew ? ' · <i>new chat</i>' : ''}`;
    const tapped = options.tapped ? ['👆 <i>Tapped a button</i>'] : [];
    // A new client always pings; after that, only when it's worth looking (a person has the chat).
    // A new chat also (re)sets the Take over / Hand back bar, in case it was never shown or got closed.
    await this.post(v, card(head, text, ...tapped), { silent: !isNew && !options.alert, panel: isNew ? PANEL : undefined });
    if (isNew) this.logger.log(`${v.label} started a chat (sent to Telegram)`);
  }

  private async post(v: Visitor, text: string, options: SendOptions = {}): Promise<TgMessage> {
    const m = await this.tg!.sendMessage(v.chatId, text, options);
    this.remember(v.chatId, m.message_id, v.conversationId);
    this.lastVisitor.set(v.chatId, v.conversationId);
    return m;
  }

  private remember(chatId: number, messageId: number, conversationId: string): void {
    this.refs.set(`${chatId}:${messageId}`, conversationId);
    if (this.refs.size > MAX_REFS) this.refs.delete(this.refs.keys().next().value!);
  }

  private reason(c: Conversation, reply: Reply): string {
    const q = reply.questionId ? questionsFor(this.businesses.get(c.businessId).type).find((x) => x.id === reply.questionId) : undefined;
    if (reply.via === 'owner') return q ? `They asked: “${q.question}”` : 'They asked something you wanted to hear about.';
    if (reply.handoff === 'no_answer_yet' && q) return `There's no saved answer for “${q.question}” yet.`;
    return REASONS[reply.handoff!];
  }

  private linkedChat(businessId: string): number | undefined {
    try {
      return this.businesses.get(businessId).telegram?.chatId;
    } catch {
      return undefined;
    }
  }

  private isInbox(chatId: number): boolean {
    return this.businesses.all().some((b) => b.telegram?.chatId === chatId);
  }

  private explain(e: Error): string {
    if (/can't initiate conversation|chat not found|bot was blocked/i.test(e.message)) {
      return `${e.message}. Open your chat with the bot in Telegram and press Start (or unblock it).`;
    }
    return e.message;
  }

  // ── Telegram → chats ──────────────────────────────────────────────────────

  async onUpdate(u: TgUpdate): Promise<void> {
    if (!this.tg) return;
    if (u.callback_query) {
      if (await this.teaching!.onButton(u.callback_query)) return;
      return this.onButton(u.callback_query);
    }

    const m = u.message;
    if (!m?.from || m.from.is_bot) return;
    const text = m.text?.trim();
    const command = text ? /^\/(\w+)(@\w+)?/.exec(text)?.[1]?.toLowerCase() : undefined;
    if (command === 'start' || command === 'help' || command === 'id') return this.help(m);

    const chatId = m.chat.id;
    if (!this.isInbox(chatId)) return;
    const by = m.from.first_name;
    if (command === 'learned') return this.teaching!.list(chatId);
    // A reply to a "Teach the assistant?" card or its edit prompt changes that answer.
    if (text && !command && (await this.teaching!.onReply(m, text))) return;

    let target: string | undefined;
    if (m.reply_to_message) {
      target = this.refs.get(`${chatId}:${m.reply_to_message.message_id}`);
      if (!target || !this.chat.conversation(target)) {
        await this.say(chatId, "That chat isn't active any more (it ended, or Baton restarted), so this didn't reach anyone.");
        return;
      }
    }

    // The bar above the typing field (swipe a client's message first to pick who).
    if (text === TAKE_OVER || command === 'takeover') return this.takeOverFor(chatId, by, target);
    if (text === HAND_BACK || command === 'ai' || command === 'release' || command === 'handback') {
      return this.handBackFor(chatId, by, target);
    }
    if (command) {
      await this.say(chatId, `Just type to reply to the client. Swipe-reply to answer a particular one, and ${HAND_BACK} gives a chat back to the assistant.`);
      return;
    }
    if (!text) {
      await this.say(chatId, 'Only text reaches clients for now.');
      return;
    }

    if (target) return this.deliver(chatId, m.message_id, target, by, text);
    const { pick, choices } = this.whoFor(chatId);
    if (pick) return this.deliver(chatId, m.message_id, pick, by, text, choices > 1);
    if (choices > 1) return this.askWho(chatId, m.message_id, by, text);
    await this.say(chatId, 'No client is chatting right now, so this didn\'t go anywhere.');
  }

  /** Clients still connected in this Telegram chat, most recent first. */
  private live(chatId: number): Visitor[] {
    return [...this.visitors.values()]
      .filter((v) => v.chatId === chatId && this.chat.conversation(v.conversationId))
      .sort((a, b) => b.lastActive - a.lastActive);
  }

  private mode(v: Visitor) {
    return this.chat.conversation(v.conversationId)?.mode;
  }

  /**
   * Gives a chat back to the assistant. It answers what the client asked meanwhile, and then, the
   * chat being over for you, you're asked whether to teach it the answers you gave.
   */
  private async handBack(conversationId: string, by: string): Promise<void> {
    await this.chat.handBack(conversationId, by);
    this.enqueue(conversationId, () => this.teaching!.offer(conversationId));
  }

  /** 🎯 Take over: the client you swiped, or the one the assistant is talking to; asks if several are. */
  private async takeOverFor(chatId: number, by: string, target?: string): Promise<void> {
    const live = this.live(chatId);
    const mine = live.filter((v) => this.mode(v) === 'human');
    let pool = target ? live.filter((v) => v.conversationId === target) : live.filter((v) => this.mode(v) !== 'human');
    if (!target) {
      const now = this.clock.now().getTime();
      const recent = pool.filter((v) => now - v.lastActive < ACTIVE_MS);
      const last = pool.find((v) => v.conversationId === this.lastVisitor.get(chatId));
      pool = recent.length ? recent : last ? [last] : [];
    }
    const [one] = pool;
    if (one && this.mode(one) === 'human') return this.say(chatId, `You're already chatting with ${one.label}. Just type.`);
    if (pool.length === 1) return this.chat.takeOver(one.conversationId, by);
    if (pool.length > 1) {
      await this.tg!.sendMessage(chatId, 'Take over which client?', { silent: true, buttons: pickButtons(pool.slice(0, 4), 'human') });
      return;
    }
    await this.say(chatId, mine.length ? `You're already chatting with ${mine[0].label}. Just type.` : 'No client is chatting right now.');
  }

  /** 🔵 Hand back: the client you swiped, or the one you're chatting with; asks if you're chatting with several. */
  private async handBackFor(chatId: number, by: string, target?: string): Promise<void> {
    const live = this.live(chatId);
    const pool = target ? live.filter((v) => v.conversationId === target) : live.filter((v) => this.mode(v) === 'human');
    const [one] = pool;
    if (one && this.mode(one) !== 'human') return this.say(chatId, `The assistant already has ${one.label}.`);
    if (pool.length === 1) return this.handBack(one.conversationId, by);
    if (pool.length > 1) {
      await this.tg!.sendMessage(chatId, 'Hand back which client?', { silent: true, buttons: pickButtons(pool.slice(0, 4), 'auto') });
      return;
    }
    await this.say(chatId, "You're not chatting with anyone. The assistant has every client.");
  }

  /** Who a plain (not swiped) reply is for: the one client active lately, or the one you're already chatting with. */
  private whoFor(chatId: number): { pick?: string; choices: number } {
    const now = this.clock.now().getTime();
    const live = [...this.visitors.values()].filter((v) => v.chatId === chatId && this.chat.conversation(v.conversationId));
    const recent = live.filter((v) => now - v.lastActive < ACTIVE_MS);
    if (recent.length === 1) return { pick: recent[0].conversationId, choices: 1 };
    if (recent.length > 1) {
      const mine = recent.filter((v) => this.chat.conversation(v.conversationId)?.mode === 'human');
      return { pick: mine.length === 1 ? mine[0].conversationId : undefined, choices: recent.length };
    }
    // Nobody wrote lately: the one the chat was last about, if they're still connected.
    const last = this.lastVisitor.get(chatId);
    return { pick: last && this.chat.conversation(last) ? last : undefined, choices: last ? 1 : 0 };
  }

  private async deliver(chatId: number, messageId: number, conversationId: string, by: string, text: string, sayWho = false): Promise<void> {
    this.chat.ownerSays(conversationId, by, text);
    this.teaching!.ownerSaid(conversationId, text);
    this.remember(chatId, messageId, conversationId);
    this.lastVisitor.set(chatId, conversationId);
    await this.idle(); // let "you're chatting with…" land first
    await this.tg!.react(chatId, messageId, SENT).catch(() => undefined);
    const v = this.visitors.get(conversationId);
    if (sayWho && v) await this.say(chatId, `↳ sent to ${v.label}`);
  }

  private async askWho(chatId: number, messageId: number, by: string, text: string): Promise<void> {
    const id = randomUUID().slice(0, 8);
    this.pending.set(id, { chatId, text, by, messageId });
    const now = this.clock.now().getTime();
    const recent = [...this.visitors.values()]
      .filter((v) => v.chatId === chatId && now - v.lastActive < ACTIVE_MS && this.chat.conversation(v.conversationId))
      .sort((a, b) => b.lastActive - a.lastActive)
      .slice(0, 4);
    await this.tg!.sendMessage(chatId, 'Who is this for? (Tip: swipe-reply to a client\'s message to skip this.)', {
      silent: true,
      buttons: [recent.map((v) => ({ text: v.label, callback_data: `r:${id}:${v.conversationId}` }))],
    });
  }

  private async onButton(q: TgCallbackQuery): Promise<void> {
    const tg = this.tg!;
    const [kind, action, conversationId] = (q.data ?? '').split(':');
    const chatId = q.message?.chat.id;
    const target = conversationId; // m:<mode>:<conversation> or r:<pending reply>:<conversation>
    const c = this.chat.conversation(target);
    if (!c || chatId === undefined || this.linkedChat(c.businessId) !== chatId) {
      await tg.answerCallback(q.id, 'This chat has ended.');
      return;
    }
    const by = q.from.first_name;
    const label = this.visitors.get(target)?.label ?? 'this client';
    if (kind === 'm') {
      // "Take over / Hand back which client?": settle the question, then do it (tapping twice is harmless).
      await tg.editMessage(chatId, q.message!.message_id, `↳ ${label}`).catch(() => undefined);
    }
    if (kind === 'm' && action === 'human') {
      if (c.mode === 'human') {
        await tg.answerCallback(q.id, `You're already chatting with ${label}. Just type.`);
        return;
      }
      this.chat.takeOver(target, by);
      await tg.answerCallback(q.id, `You're on. The assistant is paused for ${label}.`);
    } else if (kind === 'm' && action === 'auto') {
      if (c.mode === 'auto') {
        await tg.answerCallback(q.id, `The assistant already has ${label}.`);
        return;
      }
      await this.handBack(target, by);
      await tg.answerCallback(q.id, 'The assistant is answering again.');
    } else if (kind === 'r') {
      const reply = this.pending.get(action);
      this.pending.delete(action);
      if (!reply) {
        await tg.answerCallback(q.id, 'Already sent.');
        return;
      }
      await tg.answerCallback(q.id);
      const v = this.visitors.get(target)!;
      await tg.editMessage(chatId, q.message!.message_id, `↳ sent to ${v.label}`).catch(() => undefined);
      await this.deliver(chatId, reply.messageId, target, reply.by, reply.text);
    } else {
      await tg.answerCallback(q.id);
    }
  }

  private async say(chatId: number, text: string): Promise<void> {
    await this.tg!.sendMessage(chatId, text, { silent: true });
  }

  // ── Setup ─────────────────────────────────────────────────────────────────

  private async help(m: TgMessage): Promise<void> {
    const chat = m.chat;
    const linked = this.businesses.all().filter((b) => b.telegram?.chatId === chat.id).map((b) => html(b.name));
    const where = chat.type === 'private' ? 'chat' : 'group';
    const lines: string[] = [];
    if (linked.length) {
      lines.push(
        `✅ This ${where} gets the website chats for <b>${linked.join(', ')}</b>.`,
        '',
        `• ${CLIENT} Clients' messages appear here as they chat, with the ${ASSISTANT} assistant's answers.`,
        `• <b>To reply, just type</b>, or tap ${TAKE_OVER} below. The assistant steps aside for that client.`,
        '• Several clients at once? Swipe-reply to the one you mean.',
        `• ${HAND_BACK} gives a chat back to the assistant.`,
        '• When a chat you answered is over, I ask whether to save your answers so the assistant can give them next time. /learned lists what it knows.',
      );
    } else {
      lines.push(
        `This ${where}'s id is <code>${chat.id}</code>.`,
        `To get website chats here, add <code>BATON_TELEGRAM_LINKS=your-business-id=${chat.id}</code> to Baton's .env and restart.`,
      );
    }
    const problems = await this.setupProblems(chat).catch(() => []);
    lines.push(...problems.map((p) => `⚠️ ${p}`));
    await this.tg!.sendMessage(chat.id, lines.join('\n'), { panel: linked.length ? PANEL : undefined });
  }

  /** What's stopping a chat from working as an inbox, in Telegram HTML. Empty when all is well. */
  async setupProblems(chat: TgChat): Promise<string[]> {
    if (chat.type === 'private') return [];
    this.me ??= this.tg!.getMe();
    const member = await this.tg!.getChatMember(chat.id, (await this.me).id);
    // Bots that aren't admins only see commands in groups, so plain replies would be lost.
    if (member.status !== 'administrator' && member.status !== 'creator') {
      return ['Make me an <b>admin</b> of this group, so I can see your replies.'];
    }
    return [];
  }

  /** Checks every linked chat at startup and says in the terminal what needs fixing. */
  async checkChats(): Promise<void> {
    if (!this.tg) return;
    for (const b of this.businesses.all()) {
      const chatId = b.telegram?.chatId;
      if (chatId === undefined) continue;
      try {
        const chat = await this.tg.getChat(chatId);
        const where = chat.type === 'private' ? 'your chat with the bot' : `"${chat.title ?? chatId}"`;
        const problems = await this.setupProblems(chat);
        if (!problems.length) this.logger.log(`${b.name} → ${where}: ready.`);
        for (const p of problems) this.logger.warn(`${b.name} → ${where}: ${p.replace(/<[^>]+>/g, '')}`);
      } catch (e) {
        this.logger.warn(
          `${b.name} → ${chatId}: can't reach it. If it's your own chat, open the bot in Telegram and press Start; ` +
            `if it's a group, check the bot is in it. (${(e as Error).message})`,
        );
      }
    }
  }
}
