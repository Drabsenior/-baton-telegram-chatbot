import { Button, SendOptions, TelegramApi, TgChat, TgChatMember, TgMessage, TgUpdate, TgUser } from '../src/telegram/types';

export interface SentMessage extends SendOptions {
  chatId: number;
  html: string;
  messageId: number;
}

/** Records what Baton asks of Telegram, and hands out message ids. */
export class FakeTelegram implements TelegramApi {
  readonly sent: SentMessage[] = [];
  readonly edits: Array<{ chatId: number; messageId: number; html: string; buttons?: Button[][] }> = [];
  readonly answers: Array<{ id: string; text?: string }> = [];
  readonly reactions: Array<{ chatId: number; messageId: number; emoji: string }> = [];
  /** The bot's rights in groups. Change it to test setup mistakes. */
  member: TgChatMember = { status: 'administrator' };
  private nextMessage = 100;

  async getMe(): Promise<TgUser> {
    return { id: 1, is_bot: true, first_name: 'Baton', username: 'baton_test_bot' };
  }

  async getUpdates(): Promise<TgUpdate[]> {
    return [];
  }

  async sendMessage(chatId: number, html: string, options: SendOptions = {}): Promise<TgMessage> {
    const messageId = this.nextMessage++;
    this.sent.push({ chatId, html, messageId, ...options });
    return { message_id: messageId, chat: { id: chatId, type: chatId > 0 ? 'private' : 'supergroup' }, date: 0 };
  }

  async editMessage(chatId: number, messageId: number, html: string, buttons?: Button[][]): Promise<void> {
    this.edits.push({ chatId, messageId, html, buttons });
  }

  async react(chatId: number, messageId: number, emoji: string): Promise<void> {
    this.reactions.push({ chatId, messageId, emoji });
  }

  async answerCallback(id: string, text?: string): Promise<void> {
    this.answers.push({ id, text });
  }

  async getChat(chatId: number): Promise<TgChat> {
    return chatId > 0 ? { id: chatId, type: 'private' } : { id: chatId, type: 'supergroup', title: 'Inbox' };
  }

  async getChatMember(): Promise<TgChatMember> {
    return this.member;
  }

  last(): SentMessage {
    return this.sent[this.sent.length - 1];
  }

  /** Callback data of every button on a message. */
  buttons(m: SentMessage): string[] {
    return (m.buttons ?? []).flat().map((b) => b.callback_data);
  }
}
