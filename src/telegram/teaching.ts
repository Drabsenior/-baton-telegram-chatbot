import { Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { BusinessesService } from '../business/businesses.service';
import { Lesson } from '../learn/lessons';
import { Teacher } from '../learn/teacher';
import { smallTalk } from '../matcher/smalltalk';
import { normalize, tokenize } from '../matcher/text';
import { Reply } from '../matcher/types';
import type { Clock } from '../tokens';
import { quote, shorten } from './format';
import { Button, TelegramApi, TgCallbackQuery, TgMessage, html } from './types';

/** A client chat, as the relay knows it. */
export interface Client {
  conversationId: string;
  businessId: string;
  chatId: number;
  label: string;
}

/** What one chat has taught so far: questions waiting for the owner, and the answers they gave. */
interface Notes {
  client: Client;
  waiting: Array<{ text: string; questionId?: string }>;
  answered: Array<{ question: string; questionId?: string; answer: string[] }>;
  /** The owner's last message answered a question, so one straight after adds to that answer. */
  adding: boolean;
  lastAt: number;
}

/** An answer offered for saving, and its card in Telegram. */
interface Offer {
  id: string;
  businessId: string;
  chatId: number;
  label: string;
  question: string;
  answer: string;
  questionId?: string;
  status: 'open' | 'saved' | 'skipped';
  card?: number;
}

/** How long a chat you answered must be quiet to count as over. */
export const QUIET_MS = 10 * 60_000;
const MAX_PER_CHAT = 5;
const MAX_NOTES = 2000;
const MAX_LISTED = 10;

/** Greetings, thanks and "ok" aren't worth teaching. */
function isQuestion(text: string): boolean {
  return !smallTalk(tokenize(normalize(text))).kind;
}

function savedCard(question: string, answer: string): string {
  return ['📚 <b>Learned</b>', '🟢 <i>When a client asks</i>', quote(question), '🔵 <i>The assistant answers</i>', quote(answer)].join('\n\n');
}

function offerCard(o: Offer): string {
  if (o.status === 'skipped') return `📚 <i>Not saved:</i> “${html(shorten(o.question))}”`;
  if (o.status === 'saved') return savedCard(o.question, o.answer);
  return [
    `📚 <b>Teach the assistant?</b> · ${o.label}`,
    '🟢 <i>They asked</i>',
    quote(o.question),
    '🎯 <i>You answered</i>',
    quote(o.answer),
    '<i>Save it, and the assistant gives this answer when someone asks again.</i>',
  ].join('\n\n');
}

function offerButtons(o: Offer): Button[][] {
  const b = (text: string, action: string): Button => ({ text, callback_data: `l:${action}:${o.id}` });
  if (o.status === 'saved') return [[b('↩️ Undo', 'undo')]];
  if (o.status === 'skipped') return [[b('✅ Save after all', 'save')]];
  return [
    [b('✅ Save', 'save'), b('✖ Skip', 'skip')],
    [b('✏️ Question', 'q'), b('✏️ Answer', 'a')],
  ];
}

/**
 * Teaching the assistant from chats the owner answered. When such a chat is over (handed back,
 * or quiet for a while) each answer is offered as a card: save it, skip it, or edit it first.
 * Nothing is saved unless the owner says so.
 */
export class Teaching {
  private readonly notes = new Map<string, Notes>();
  private readonly offers = new Map<string, Offer>();
  /** `chatId:messageId` of a card or an edit prompt → what a reply to it changes. */
  private readonly replies = new Map<string, { offerId: string; field: 'question' | 'answer'; prompt: boolean }>();

  constructor(
    private readonly tg: TelegramApi,
    private readonly teacher: Teacher,
    private readonly businesses: BusinessesService,
    private readonly clock: Clock,
    private readonly logger: Logger,
  ) {}

  // ── Taking notes as the chat goes ─────────────────────────────────────────

  /** A client's message, with the assistant's reply if it answered. */
  heard(c: Client, text: string, reply?: Reply): void {
    const n = this.notesFor(c);
    n.lastAt = this.clock.now().getTime();
    n.adding = false;
    // The assistant coped, or gave your own answer and just let you know: nothing to learn.
    if (reply && (!reply.handoff || reply.via === 'owner')) {
      n.waiting = [];
      return;
    }
    if (reply?.handoff === 'asked_for_person' || !isQuestion(text)) return;
    n.waiting.push({ text, questionId: reply?.questionId });
  }

  /** The owner's message to a client: the answer to what they were waiting on. */
  ownerSaid(conversationId: string, text: string): void {
    const n = this.notes.get(conversationId);
    if (!n) return;
    n.lastAt = this.clock.now().getTime();
    if (n.waiting.length) {
      n.answered.push({
        question: n.waiting.map((w) => w.text).join('\n'),
        questionId: n.waiting.length === 1 ? n.waiting[0].questionId : undefined,
        answer: [text],
      });
      n.waiting = [];
      n.adding = true;
    } else if (n.adding) {
      n.answered.at(-1)?.answer.push(text);
    }
  }

  /** The assistant answered a question the owner had left, after a hand back: nothing to learn there. */
  settled(conversationId: string, text: string): void {
    const n = this.notes.get(conversationId);
    if (n) n.waiting = n.waiting.filter((w) => w.text !== text);
  }

  // ── Asking when the chat is over ──────────────────────────────────────────

  /** Offers this chat's answers for saving, if there are any. */
  async offer(conversationId: string): Promise<void> {
    const n = this.notes.get(conversationId);
    if (!n?.answered.length) return;
    const answered = n.answered.splice(0).slice(-MAX_PER_CHAT);
    n.adding = false;
    for (const a of answered) {
      const o: Offer = {
        id: randomUUID().replace(/-/g, '').slice(0, 10),
        businessId: n.client.businessId,
        chatId: n.client.chatId,
        label: n.client.label,
        question: a.question,
        answer: a.answer.join('\n'),
        questionId: a.questionId,
        status: 'open',
      };
      this.offers.set(o.id, o);
      const m = await this.tg.sendMessage(o.chatId, offerCard(o), { silent: true, buttons: offerButtons(o) });
      o.card = m.message_id;
      this.replies.set(`${o.chatId}:${m.message_id}`, { offerId: o.id, field: 'answer', prompt: false });
    }
    const count = answered.length === 1 ? 'an answer' : `${answered.length} answers`;
    this.logger.log(`Asked whether to save ${count} from the chat with ${n.client.label} (sent to Telegram)`);
  }

  /** Chats you answered that have gone quiet count as over. */
  async sweep(): Promise<void> {
    const now = this.clock.now().getTime();
    for (const [id, n] of this.notes) {
      if (n.answered.length && now - n.lastAt >= QUIET_MS) await this.offer(id);
    }
  }

  // ── The owner's taps and edits ────────────────────────────────────────────

  /** Handles `l:` buttons. False if the button isn't one of these. */
  async onButton(q: TgCallbackQuery): Promise<boolean> {
    const [kind, action, id] = (q.data ?? '').split(':');
    if (kind !== 'l') return false;
    const chatId = q.message?.chat.id;
    if (action === 'forget') {
      await this.forget(q, id);
      return true;
    }
    const o = this.offers.get(id);
    if (!o || o.chatId !== chatId) {
      await this.tg.answerCallback(q.id, 'This is from before Baton restarted. /learned shows what the assistant knows.');
      return true;
    }

    if (action === 'q' || action === 'a') {
      const field = action === 'q' ? 'question' : 'answer';
      await this.tg.answerCallback(q.id);
      const m = await this.tg.sendMessage(
        o.chatId,
        field === 'answer'
          ? '✏️ <b>Send the answer</b> the assistant should give.'
          : '✏️ <b>Send the question</b> the way clients would ask it.',
        { silent: true, askReply: field === 'answer' ? 'The answer clients should get' : 'The question, in your words' },
      );
      this.replies.set(`${o.chatId}:${m.message_id}`, { offerId: o.id, field, prompt: true });
      return true;
    }

    try {
      if (action === 'save') {
        this.teacher.save(o.businessId, this.lessonOf(o));
        o.status = 'saved';
        await this.tg.answerCallback(q.id, 'Saved. The assistant will answer this from now on.');
        this.logger.log(`Saved an answer from the chat with ${o.label}: "${shorten(o.question)}"`);
      } else if (action === 'skip') {
        o.status = 'skipped';
        await this.tg.answerCallback(q.id, 'Not saved.');
      } else if (action === 'undo') {
        this.teacher.forget(o.id);
        o.status = 'open';
        await this.tg.answerCallback(q.id, "Undone. The assistant won't use this answer.");
      } else {
        await this.tg.answerCallback(q.id);
        return true;
      }
    } catch (e) {
      this.logger.warn(`Couldn't save the answer: ${(e as Error).message}`);
      await this.tg.answerCallback(q.id, "Couldn't save it. Check Baton's terminal.");
      return true;
    }
    await this.redraw(o);
    return true;
  }

  /** A reply to a card or an edit prompt: the new answer (or question). False if it's not one. */
  async onReply(m: TgMessage, text: string): Promise<boolean> {
    if (!m.reply_to_message) return false;
    const key = `${m.chat.id}:${m.reply_to_message.message_id}`;
    const target = this.replies.get(key);
    const o = target && this.offers.get(target.offerId);
    if (!target || !o) return false;

    o[target.field] = text;
    if (o.status === 'skipped') o.status = 'open';
    if (o.status === 'saved') this.teacher.save(o.businessId, this.lessonOf(o));
    await this.redraw(o);
    await this.tg.react(m.chat.id, m.message_id, '👌').catch(() => undefined);
    if (target.prompt) {
      this.replies.delete(key);
      const what = target.field === 'answer' ? 'Answer' : 'Question';
      await this.tg.editMessage(m.chat.id, m.reply_to_message.message_id, `✏️ ${what} updated.`).catch(() => undefined);
    }
    return true;
  }

  /** /learned: everything the assistant has been taught here, newest first, each with Forget. */
  async list(chatId: number): Promise<void> {
    const lessons = this.businesses
      .all()
      .filter((b) => b.telegram?.chatId === chatId)
      .flatMap((b) => this.teacher.saved(b.id));
    if (!lessons.length) {
      await this.tg.sendMessage(
        chatId,
        "📚 The assistant hasn't learned any of your answers yet.\n\n<i>When a chat you answered is over, I'll ask whether to save your answers for next time.</i>",
        { silent: true },
      );
      return;
    }
    const more = lessons.length > MAX_LISTED ? ` (the newest ${MAX_LISTED} are below)` : '';
    await this.tg.sendMessage(chatId, `📚 <b>The assistant has learned ${lessons.length} of your answers</b>${more}`, { silent: true });
    for (const l of lessons.slice(0, MAX_LISTED)) {
      await this.tg.sendMessage(chatId, savedCard(l.question, l.answer), {
        silent: true,
        buttons: [[{ text: '🗑 Forget', callback_data: `l:forget:${l.id}` }]],
      });
    }
  }

  private async forget(q: TgCallbackQuery, id: string): Promise<void> {
    const found = this.teacher.find(id);
    const chatId = q.message?.chat.id;
    if (!found || this.businesses.get(found.businessId).telegram?.chatId !== chatId) {
      await this.tg.answerCallback(q.id, 'Already forgotten.');
      return;
    }
    this.teacher.forget(id);
    await this.tg.answerCallback(q.id, "Forgotten. The assistant won't use this answer.");
    await this.tg.editMessage(chatId!, q.message!.message_id, `🗑 <i>Forgotten:</i> “${html(shorten(found.lesson.question))}”`).catch(() => undefined);
    const o = this.offers.get(id);
    if (o?.status === 'saved') {
      o.status = 'open';
      await this.redraw(o);
    }
  }

  private lessonOf(o: Offer): Omit<Lesson, 'savedAt'> {
    return { id: o.id, question: o.question, answer: o.answer, questionId: o.questionId };
  }

  private async redraw(o: Offer): Promise<void> {
    if (o.card === undefined) return;
    await this.tg.editMessage(o.chatId, o.card, offerCard(o), offerButtons(o)).catch(() => undefined);
  }

  private notesFor(c: Client): Notes {
    let n = this.notes.get(c.conversationId);
    if (!n) {
      n = { client: c, waiting: [], answered: [], adding: false, lastAt: 0 };
      this.notes.set(c.conversationId, n);
      if (this.notes.size > MAX_NOTES) this.notes.delete(this.notes.keys().next().value!);
    }
    return n;
  }
}
