/** The slice of the Telegram Bot API that Baton uses. */

export interface TgUser {
  id: number;
  is_bot: boolean;
  first_name: string;
  username?: string;
}

export interface TgChat {
  id: number;
  type: 'private' | 'group' | 'supergroup' | 'channel';
  title?: string;
  is_forum?: boolean;
}

export interface TgMessage {
  message_id: number;
  from?: TgUser;
  chat: TgChat;
  date: number;
  text?: string;
  /** The message this one answers, when the owner swipes to reply. */
  reply_to_message?: TgMessage;
}

/** The bot's own membership in a group (only the fields Baton checks). */
export interface TgChatMember {
  status: 'creator' | 'administrator' | 'member' | 'restricted' | 'left' | 'kicked';
  can_manage_topics?: boolean;
}

export interface TgCallbackQuery {
  id: string;
  from: TgUser;
  message?: TgMessage;
  data?: string;
}

export interface TgUpdate {
  update_id: number;
  message?: TgMessage;
  callback_query?: TgCallbackQuery;
}

export interface Button {
  text: string;
  callback_data: string;
}

/** A bar of buttons above the typing field. It stays until replaced; tapping one sends its text. */
export interface Panel {
  buttons: string[];
  /** Shown in the empty typing field. */
  placeholder?: string;
}

export interface SendOptions {
  /** Buttons on the message itself. */
  buttons?: Button[][];
  /** Sets the bar above the typing field instead (a message can carry one or the other). */
  panel?: Panel;
  /** Opens a reply to this message, so the owner's next message answers it. The text is a placeholder. */
  askReply?: string;
  /** Arrives without a sound or a notification. */
  silent?: boolean;
}

/** Everything Baton asks of Telegram, so tests can swap in a fake. Text is Telegram HTML. */
export interface TelegramApi {
  getMe(): Promise<TgUser>;
  getUpdates(offset: number, timeoutSeconds: number, signal?: AbortSignal): Promise<TgUpdate[]>;
  sendMessage(chatId: number, html: string, options?: SendOptions): Promise<TgMessage>;
  editMessage(chatId: number, messageId: number, html: string, buttons?: Button[][]): Promise<void>;
  /** Puts an emoji reaction on a message (used as a "delivered" tick). */
  react(chatId: number, messageId: number, emoji: string): Promise<void>;
  answerCallback(callbackId: string, text?: string): Promise<void>;
  getChat(chatId: number): Promise<TgChat>;
  getChatMember(chatId: number, userId: number): Promise<TgChatMember>;
}

/** Escapes text for Telegram's HTML mode. */
export function html(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
