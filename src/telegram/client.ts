import { ChatThrottle } from './throttle';
import { Button, Panel, SendOptions, TelegramApi, TgChat, TgChatMember, TgMessage, TgUpdate, TgUser } from './types';

/** A Telegram API error. Never carries the token. */
export class TelegramError extends Error {
  constructor(
    readonly method: string,
    readonly code: number | undefined,
    description: string,
  ) {
    super(`Telegram ${method} failed${code ? ` (${code})` : ''}: ${description}`);
  }
}

interface ApiResponse<T> {
  ok: boolean;
  result?: T;
  error_code?: number;
  description?: string;
  parameters?: { retry_after?: number };
}

const keyboard = (buttons?: Button[][]) => (buttons?.length ? { inline_keyboard: buttons } : undefined);

/** A reply keyboard: one row of buttons that stays above the typing field. */
const bar = (panel: Panel) => ({
  keyboard: [panel.buttons.map((text) => ({ text }))],
  resize_keyboard: true,
  is_persistent: true,
  input_field_placeholder: panel.placeholder,
});

/** A message carries one kind of markup: its own buttons, the bar, or "reply to this". */
function markup(options: SendOptions): object | undefined {
  if (options.buttons?.length) return keyboard(options.buttons);
  if (options.panel) return bar(options.panel);
  if (options.askReply !== undefined) return { force_reply: true, input_field_placeholder: options.askReply || undefined };
  return undefined;
}

/** Talks to the Telegram Bot API over HTTPS. Messages to one group are throttled and kept in order. */
export class TelegramClient implements TelegramApi {
  private readonly throttle = new ChatThrottle();

  constructor(
    private readonly token: string,
    private readonly fetchFn: typeof fetch = fetch,
    /** How long any request but a long poll may take. */
    private readonly timeoutMs = 15_000,
  ) {}

  getMe(): Promise<TgUser> {
    return this.call('getMe', {});
  }

  getUpdates(offset: number, timeoutSeconds: number, signal?: AbortSignal): Promise<TgUpdate[]> {
    return this.call('getUpdates', { offset, timeout: timeoutSeconds, allowed_updates: ['message', 'callback_query'] }, signal);
  }

  sendMessage(chatId: number, html: string, options: SendOptions = {}): Promise<TgMessage> {
    return this.throttle.run(chatId, () =>
      this.call<TgMessage>('sendMessage', {
        chat_id: chatId,
        text: html,
        parse_mode: 'HTML',
        disable_notification: options.silent,
        link_preview_options: { is_disabled: true },
        reply_markup: markup(options),
      }),
    );
  }

  async editMessage(chatId: number, messageId: number, html: string, buttons?: Button[][]): Promise<void> {
    await this.call('editMessageText', {
      chat_id: chatId,
      message_id: messageId,
      text: html,
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true },
      reply_markup: keyboard(buttons) ?? { inline_keyboard: [] },
    });
  }

  async react(chatId: number, messageId: number, emoji: string): Promise<void> {
    await this.call('setMessageReaction', { chat_id: chatId, message_id: messageId, reaction: [{ type: 'emoji', emoji }] });
  }

  async answerCallback(callbackId: string, text?: string): Promise<void> {
    await this.call('answerCallbackQuery', { callback_query_id: callbackId, text });
  }

  getChat(chatId: number): Promise<TgChat> {
    return this.call('getChat', { chat_id: chatId });
  }

  getChatMember(chatId: number, userId: number): Promise<TgChatMember> {
    return this.call('getChatMember', { chat_id: chatId, user_id: userId });
  }

  private async call<T>(method: string, body: object, signal?: AbortSignal): Promise<T> {
    // Long polls wait up to their own timeout; everything else gets a short limit, so a request
    // lost to a network drop can't hold up the messages queued behind it.
    const limitMs = method === 'getUpdates' ? ((body as { timeout?: number }).timeout ?? 0) * 1000 + 10_000 : this.timeoutMs;
    for (let attempt = 0; ; attempt++) {
      const timeout = AbortSignal.timeout(limitMs);
      let res: Response;
      try {
        res = await this.fetchFn(`https://api.telegram.org/bot${this.token}/${method}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
          signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        });
      } catch (e) {
        if (signal?.aborted) throw e;
        if (timeout.aborted) throw new TelegramError(method, undefined, `no answer from api.telegram.org in ${limitMs / 1000} s`);
        // The request never got an answer: try again a couple of times before giving up.
        if (method !== 'getUpdates' && attempt < 2) {
          await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
          continue;
        }
        // Network errors can echo the URL, and the URL holds the token: say less.
        throw new TelegramError(method, undefined, 'could not reach api.telegram.org');
      }
      const json = (await res.json().catch(() => ({ ok: false, description: `HTTP ${res.status}` }))) as ApiResponse<T>;
      if (json.ok) return json.result as T;
      if (json.error_code === 429 && attempt < 3) {
        await new Promise((r) => setTimeout(r, (json.parameters?.retry_after ?? 1) * 1000));
        continue;
      }
      throw new TelegramError(method, json.error_code, json.description ?? 'unknown error');
    }
  }
}
