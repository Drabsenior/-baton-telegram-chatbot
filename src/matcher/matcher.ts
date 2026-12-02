import { Business } from '../business/types';
import { render, teamOf } from './answers';
import { Embedder, dot } from './embedder';
import { Entities, NO_ENTITIES, findEntities, inSpan } from './entities';
import { Candidate, Knowledge, SLOT_TOKEN } from './knowledge';
import { SmallTalkKind, smallTalk } from './smalltalk';
import { contentWords, correct, isStop, normalize, stem, tokenize } from './text';
import { ConversationState, OTHER, Option, Reply, ScoreRow } from './types';

export interface MatcherOptions {
  /** Score needed to answer outright. */
  answerAt: number;
  /** Score needed to offer "Did you mean". Below it, a person is asked. */
  clarifyAt: number;
  /** How far ahead of a different question the best one must be to answer outright. */
  margin: number;
  /** How much meaning counts against shared words (0–1). */
  semanticWeight: number;
  /** How much words the business never uses pull the score down (0–1). */
  novelPenalty: number;
  /** Options within this distance of the best one go into "Did you mean". */
  clarifySpread: number;
  /** A question this far ahead of every other is answered even below `answerAt`... */
  clearLead: number;
  /** ...plus this much more lead per share of unfamiliar words in the message. */
  noveltyLead: number;
}

export const DEFAULT_OPTIONS: MatcherOptions = {
  answerAt: 0.55,
  clarifyAt: 0.4,
  margin: 0.06,
  semanticWeight: 0.6,
  novelPenalty: 0.5,
  clarifySpread: 0.12,
  clearLead: 0.2,
  noveltyLead: 0.1,
};

const PRICE = /\b(how much|price|prices|pricing|cost|costs|charge|fee|fees)\b/;
const HAVE =
  /\b(do|does|did) \w+ (have|sell|offer|make|stock|serve|carry|know|use|work with|support)\b|\bhave you (got|used|worked with)\b|\b(in stock|available)\b|\bcan (i|we) (buy|order|have)\b|\b(can|could) (you|he|she|they) (work with|use|handle|code in|build with)\b|\bgot any\b|\bexperience with\b/;
const FOLLOW_UP = /^(and|also|or|plus|what about|how about|same for)\b/;
/** Third person ("is he available?") reads like the second person the wordings use. */
const PRONOUNS: Record<string, string> = { he: 'you', she: 'you', him: 'you', his: 'your', her: 'your' };

export class UnknownQuestionError extends Error {
  constructor(readonly questionId: string) {
    super(`No question "${questionId}" for this business.`);
  }
}

interface Ranked {
  candidate: Candidate;
  score: number;
  semantic: number;
  keyword: number;
}

const row = (r: Ranked): ScoreRow => ({ id: r.candidate.id, score: r.score, semantic: r.semantic, keyword: r.keyword });

/**
 * Answers a message without a chat model:
 *   1. small talk by rules,
 *   2. things on the owner's own lists (menu items, delivery areas, days),
 *   3. the closest question by meaning and by shared words,
 *   4. "Did you mean" when unsure, and a person when it can't tell.
 */
export class Matcher {
  private readonly built = new WeakMap<Business, Promise<Knowledge>>();

  constructor(
    readonly embedder: Embedder,
    readonly options: MatcherOptions = DEFAULT_OPTIONS,
  ) {}

  knowledge(b: Business): Promise<Knowledge> {
    let k = this.built.get(b);
    if (!k) {
      k = Knowledge.build(b, this.embedder);
      k.catch(() => this.built.delete(b));
      this.built.set(b, k);
    }
    return k;
  }

  async greet(b: Business): Promise<Reply> {
    return this.smallTalkReply('greeting', b, await this.knowledge(b));
  }

  async reply(b: Business, state: ConversationState, message: string, now: Date): Promise<Reply> {
    const k = await this.knowledge(b);
    const typed = tokenize(normalize(message));
    const words = correct(typed, k.vocab);

    // Small talk as typed first: spelling fixes lean on the business's own words, and would turn
    // a café's "take care" into "take cake". Then corrected, so "thnks" still counts as thanks.
    const asTyped = smallTalk(typed);
    const talk = asTyped.kind ? asTyped : smallTalk(words);
    if (talk.kind) {
      state.pending = undefined;
      return this.smallTalkReply(talk.kind, b, k, state);
    }
    state.closing = undefined; // a real question: the chat is going again

    const rest = talk.rest;
    const ents = findEntities(rest, b, now, k.idf);
    const sentence = rest.join(' ');
    const asksPrice = PRICE.test(sentence);
    const asksHave = HAVE.test(sentence);
    const leftover = rest.filter((w, i) => !isStop(w) && !inSpan(ents, i) && !k.names.has(stem(w)));
    const last = state.lastTopic ? k.byId(state.lastTopic.questionId) : undefined;

    // "And on Sunday?" carries on the last topic.
    if (last && isFollowUp(sentence, leftover, ents) && accepts(last, ents)) {
      return this.answer(last, b, merge(state.lastTopic!.entities, ents), now, state);
    }

    // 1. Things on the owner's own list answer straight from it.
    if (ents.items.length) {
      const bare = leftover.length === 0;
      const prices = k.byKind('prices');
      const offering = k.byId('offering');
      if (prices && ents.items.some((i) => i.price) && (asksPrice || (bare && last?.kind === 'prices'))) {
        return this.answer(prices, b, ents, now, state);
      }
      if (offering && (asksHave || bare)) return this.answer(offering, b, ents, now, state);
    }

    // 2. Score every question.
    const { ranked, novelShare } = await this.rank(k, rest, ents);
    const top = ranked[0];
    const rival = ranked.find((r) => r !== top && (!top.candidate.group || r.candidate.group !== top.candidate.group));
    const scores = ranked.slice(0, 3).map(row);
    const debug = { scores, novelty: novelShare };
    const { answerAt, clarifyAt, margin, clearLead } = this.options;
    const lead = rival ? top.score - rival.score : top.score;

    // 3. Confident, or far ahead of everything else. Unfamiliar words raise the bar.
    const farAhead = top.score >= clarifyAt && lead >= clearLead + this.options.noveltyLead * novelShare;
    if ((top.score >= answerAt && lead >= margin) || farAhead) {
      return { ...this.answer(top.candidate, b, ents, now, state, sentence), ...debug };
    }
    if (top.score >= clarifyAt) return { ...this.clarify(ranked, message, state), ...debug };

    state.pending = undefined;
    const team = teamOf(b);
    return asksHave
      ? { type: 'handoff', handoff: 'unknown_item', text: `I'm not sure about that one, so I've asked ${team} to check and reply here.`, ...debug }
      : { type: 'handoff', handoff: 'no_match', text: `I'm not sure I can answer that, so I've asked ${team} to reply here.`, ...debug };
  }

  /** A tapped button: a "Did you mean" choice (which teaches the bot) or a suggestion. */
  async choose(b: Business, state: ConversationState, questionId: string, now: Date): Promise<Reply> {
    const k = await this.knowledge(b);
    const pending = state.pending;
    state.pending = undefined;
    if (questionId === OTHER) {
      return { type: 'handoff', handoff: 'no_match', text: `No problem. I've asked ${teamOf(b)} to reply here.` };
    }
    const c = k.byId(questionId);
    if (!c) throw new UnknownQuestionError(questionId);

    let ents: Entities = NO_ENTITIES;
    if (pending) {
      ents = findEntities(smallTalk(correct(tokenize(normalize(pending.text)), k.vocab)).rest, b, now, k.idf);
      if (pending.questionIds.includes(questionId)) await this.learn(b, questionId, pending.text);
    }
    return this.answer(c, b, ents, now, state);
  }

  /** Remembers that this wording means this question. */
  async learn(b: Business, questionId: string, text: string): Promise<void> {
    const wording = normalize(text);
    if (!wording) return;
    const list = ((b.learned ??= {})[questionId] ??= []);
    if (list.includes(wording) || list.length >= 50) return;
    list.push(wording);
    await (await this.knowledge(b)).addPhrase(questionId, wording);
  }

  private async rank(k: Knowledge, words: string[], ents: Entities): Promise<{ ranked: Ranked[]; novelShare: number }> {
    const slotted = words.map((w, i) => {
      const span = inSpan(ents, i);
      return span ? SLOT_TOKEN[span.type] : w;
    });
    // The business's own words (its name, menu, areas) are neither a match nor a surprise.
    // Numbers ("at 8", "for 4") are details, not topics.
    const terms = new Set(
      contentWords(slotted).filter((t) => !/^\d+$/.test(t) && (k.idf.has(t) || !k.neutral.has(t))),
    );
    const weights = new Map<string, number>();
    let total = 0;
    let novel = 0;
    for (const t of terms) {
      const w = k.idf.get(t) ?? k.maxIdf;
      weights.set(t, w);
      total += w;
      if (!k.idf.has(t)) novel += w;
    }
    const novelShare = total ? novel / total : 0;
    const spoken = words.map((w) => (k.names.has(stem(w)) ? 'you' : (PRONOUNS[w] ?? w)));
    const [vector] = await this.embedder.embed([spoken.join(' ') || '?']);
    const { semanticWeight: sw, novelPenalty } = this.options;

    const ranked = k.candidates
      .map((c) => {
        let hit = 0;
        for (const [t, w] of weights) if (c.terms.has(t)) hit += w;
        const keyword = total ? hit / total : 0;
        let semantic = 0;
        for (const v of c.vectors) semantic = Math.max(semantic, dot(vector, v));
        const score = (sw * semantic + (1 - sw) * keyword) * (1 - novelPenalty * novelShare) + entityBonus(c, ents);
        return { candidate: c, score, semantic, keyword };
      })
      .sort((a, b) => b.score - a.score);
    return { ranked, novelShare };
  }

  private clarify(ranked: Ranked[], message: string, state: ConversationState): Reply {
    const best = ranked[0].score;
    const seen = new Set<string>();
    const options: Option[] = [];
    for (const r of ranked) {
      if (r.score < this.options.clarifyAt || r.score < best - this.options.clarifySpread) break;
      const key = r.candidate.group ?? r.candidate.id;
      if (seen.has(key)) continue;
      seen.add(key);
      options.push({ questionId: r.candidate.id, label: r.candidate.label });
      if (options.length === 3) break;
    }
    state.pending = { text: message, questionIds: options.map((o) => o.questionId) };
    return {
      type: 'clarify',
      text: options.length > 1 ? 'Just to check, which of these do you mean?' : 'Just to check, is this what you mean?',
      options: [...options, { questionId: OTHER, label: '💬 Something else' }],
    };
  }

  /** `asked`: the message, cleaned up, for answers that depend on how it was asked. */
  private answer(c: Candidate, b: Business, ents: Entities, now: Date, state: ConversationState, asked = ''): Reply {
    state.lastTopic = { questionId: c.id, entities: ents };
    state.pending = undefined;
    const r = render(c, b, ents, now, asked);
    if (!r) {
      return c.kind === 'offering'
        ? { type: 'handoff', handoff: 'unknown_item', questionId: c.id,
            text: `I'm not sure about that one, so I've asked ${teamOf(b)} to check and reply here.` }
        : { type: 'handoff', handoff: 'no_answer_yet', questionId: c.id,
            text: `Good question! I don't have that information yet, so I've asked ${teamOf(b)} to reply here.` };
    }
    return { type: r.handoff ? 'handoff' : 'answer', text: r.text, questionId: c.id, handoff: r.handoff, via: r.via };
  }

  /**
   * Small talk by rules. Goodbyes are said once: "thanks" gets "anything else?", and the next thanks
   * or goodbye gets a goodbye. After that, more thanks, goodbyes and waves get no reply at all.
   */
  private smallTalkReply(kind: SmallTalkKind, b: Business, k: Knowledge, state?: ConversationState): Reply {
    const winding = kind === 'bye' || kind === 'thanks' || kind === 'ack';
    if (state?.closing === 'done' && (winding || kind === 'empty')) return { type: 'none', text: '', via: 'smalltalk' };
    if (state) {
      const sayBye = kind === 'bye' || (winding && state.closing === 'asked');
      state.closing = sayBye ? 'done' : winding ? 'asked' : undefined;
      if (sayBye) kind = 'bye';
    }
    const team = teamOf(b);
    const texts: Record<SmallTalkKind, string> = {
      greeting: b.templates?.greeting ?? `Hi! 👋 Ask me anything about ${b.name}, or tap a question below.`,
      thanks: "You're welcome! Anything else I can help with?",
      bye: 'Thanks for stopping by. Have a lovely day! 👋',
      ack: "👍 Anything else you'd like to know?",
      how_are_you: "Doing well, thanks for asking! What can I help you with?",
      bot: `I'm an automated assistant for ${b.name}. I can answer most questions, and I'll get ${team} whenever you'd like a person.`,
      empty: "Sorry, I didn't catch that. What would you like to know?",
    };
    const withButtons = kind === 'greeting' || kind === 'empty';
    return { type: 'answer', text: texts[kind], via: 'smalltalk', options: withButtons ? suggestions(b, k) : undefined };
  }
}

function suggestions(b: Business, k: Knowledge): Option[] {
  const ids = b.quickReplies ?? ['open_now', 'prices', 'location', 'contact'];
  return ids.flatMap((id) => {
    const c = k.byId(id);
    return c ? [{ questionId: c.id, label: c.label }] : [];
  });
}

function entityBonus(c: Candidate, e: Entities): number {
  if (e.areas.length && c.kind === 'delivery') return 0.1;
  if (e.days.length && (c.kind === 'hours' || c.kind === 'open_now')) return 0.05;
  if (e.items.length && (c.kind === 'prices' || c.kind === 'offering')) return 0.05;
  return 0;
}

function isFollowUp(sentence: string, leftover: string[], e: Entities): boolean {
  const hasThing = e.days.length + e.items.length + e.areas.length > 0;
  return hasThing && (FOLLOW_UP.test(sentence) || leftover.length === 0);
}

/** Can the last topic use what this message mentions? */
function accepts(c: Candidate, e: Entities): boolean {
  if (e.days.length) return c.kind === 'hours' || c.kind === 'open_now';
  if (e.areas.length) return c.kind === 'delivery';
  if (e.items.length) return c.kind === 'prices' || c.kind === 'offering';
  return false;
}

function merge(before: Entities, now: Entities): Entities {
  return {
    items: now.items.length ? now.items : before.items,
    areas: now.areas.length ? now.areas : before.areas,
    days: now.days.length ? now.days : before.days,
    spans: now.spans,
  };
}
