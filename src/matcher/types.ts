import { Entities } from './entities';

/** Why a person is being brought in. */
export type HandoffReason =
  | 'asked_for_person' // they asked for one
  | 'needs_person' // the question always needs one (quotes, complaints), or the owner said so
  | 'no_answer_yet' // a known question the owner hasn't answered
  | 'unknown_item' // "do you have X?" and X isn't on the list
  | 'no_match'; // the bot doesn't know what they mean

export interface Option {
  questionId: string;
  label: string;
}

export interface ScoreRow {
  id: string;
  score: number;
  semantic: number;
  keyword: number;
}

export interface Reply {
  /** `none`: nothing to say, because the chat has wound down (goodbyes were said, and this is another one). */
  type: 'answer' | 'clarify' | 'handoff' | 'none';
  text: string;
  questionId?: string;
  /** Buttons: "Did you mean" choices, or suggestions. */
  options?: Option[];
  handoff?: HandoffReason;
  /** Where the words came from. */
  via?: 'smalltalk' | 'computed' | 'owner' | 'default';
  /** The best few matches, for debugging and evals. */
  scores?: ScoreRow[];
  /** Share of the message made of words the business never uses (0–1), for debugging. */
  novelty?: number;
}

/** What the bot remembers between messages in one chat. */
export interface ConversationState {
  lastTopic?: { questionId: string; entities: Entities };
  /** The message behind an open "Did you mean", so a tap can teach the bot. */
  pending?: { text: string; questionIds: string[] };
  /**
   * How the chat is winding down: `asked` = the bot asked "anything else?", so the next thanks or
   * goodbye gets a goodbye; `done` = it said goodbye, so more thanks and goodbyes get no reply.
   */
  closing?: 'asked' | 'done';
}

/** The "Something else" button. */
export const OTHER = 'other';
