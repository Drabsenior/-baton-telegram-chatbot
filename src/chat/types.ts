import { ConversationState, HandoffReason, Option, Reply } from '../matcher/types';

/**
 * Who is answering:
 *   auto    = the bot answers by itself
 *   human   = a person took over; the bot stays quiet
 *   copilot = the bot drafts each reply, a person sends or skips it
 */
export type Mode = 'auto' | 'human' | 'copilot';

/** One line of the chat as the visitor sees it. Widgets render these in order. */
export interface ChatEvent {
  /** 1, 2, 3… within the conversation, so a widget can resume after a reconnect. */
  id: number;
  at: string;
  from: 'visitor' | 'bot' | 'owner' | 'system';
  text: string;
  /** The person's name, for owner messages. */
  name?: string;
  /** Buttons under a bot message. */
  options?: Option[];
}

/** A reply the bot wrote in copilot mode, waiting for a person to send or skip it. */
export interface Draft {
  id: string;
  text: string;
  options?: Option[];
  /** The visitor message it answers. */
  answering: string;
  /** Set when the bot had no real answer, so there's nothing worth sending. */
  handoff?: HandoffReason;
}

export interface Conversation {
  id: string;
  businessId: string;
  startedAt: string;
  mode: Mode;
  /** The person who took over, as the visitor sees them. */
  agent?: string;
  /** The matcher's memory: last topic, open "Did you mean". */
  state: ConversationState;
  events: ChatEvent[];
  draft?: Draft;
}

/** Things that happen in chats, for Telegram (and anything else that watches). */
export type HubEvent =
  /**
   * The bot answered a visitor by itself (a `none` reply means it chose to say nothing). `late`: the
   * visitor's message came while a person had the chat, so they've seen it; the bot answers it after a hand back.
   */
  | { type: 'exchange'; conversation: Conversation; visitor: string; reply: Reply; tapped: boolean; late?: boolean }
  /** A visitor wrote while a person is in charge. */
  | { type: 'visitor'; conversation: Conversation; text: string }
  /** Copilot: the bot drafted a reply. */
  | { type: 'draft'; conversation: Conversation; draft: Draft }
  /** A draft was sent, skipped, or replaced by the person's own reply. */
  | { type: 'draft_done'; conversation: Conversation; draft: Draft; outcome: 'sent' | 'skipped' | 'replaced' }
  /** Someone switched who answers. */
  | { type: 'mode'; conversation: Conversation; mode: Mode; by: string };
