import { TelegramClient } from '../src/telegram/client';

const ok = (result: unknown) => new Response(JSON.stringify({ ok: true, result }));

describe('TelegramClient', () => {
  it("gives up on a request that never answers, so later messages aren't stuck behind it", async () => {
    const hang: typeof fetch = (_url, init) =>
      new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))));
    const client = new TelegramClient('secret-token', hang, 50);
    await expect(client.getMe()).rejects.toThrow('no answer from api.telegram.org');
  });

  it('retries a send that hit a network error', async () => {
    let calls = 0;
    const flaky: typeof fetch = async () => {
      calls++;
      if (calls < 3) throw new TypeError('fetch failed');
      return ok({ message_id: 5, chat: { id: 1, type: 'private' }, date: 0 });
    };
    const client = new TelegramClient('secret-token', flaky, 1000);
    await expect(client.sendMessage(1, 'hi')).resolves.toMatchObject({ message_id: 5 });
    expect(calls).toBe(3);
  }, 10_000);

  it('sends the Take over bar as a keyboard that stays above the typing field', async () => {
    let body: Record<string, unknown> = {};
    const capture: typeof fetch = async (_url, init) => {
      body = JSON.parse(String(init?.body));
      return ok({ message_id: 5, chat: { id: 1, type: 'private' }, date: 0 });
    };
    const client = new TelegramClient('secret-token', capture, 1000);
    await client.sendMessage(1, 'hi', { panel: { buttons: ['🎯 Take over', '🔵 Hand back'], placeholder: 'Type to reply' } });
    expect(body.reply_markup).toEqual({
      keyboard: [[{ text: '🎯 Take over' }, { text: '🔵 Hand back' }]],
      resize_keyboard: true,
      is_persistent: true,
      input_field_placeholder: 'Type to reply',
    });
  });

  it('never puts the token in an error', async () => {
    const down: typeof fetch = async (url) => {
      throw new TypeError(`fetch failed: ${String(url)}`);
    };
    const client = new TelegramClient('secret-token', down, 1000);
    const error = await client.getMe().catch((e: Error) => e);
    expect(String(error)).not.toContain('secret-token');
  }, 10_000);
});
