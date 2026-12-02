import { parseTelegramLinks } from '../src/business/businesses.service';
import { ChatThrottle, waitMs } from '../src/telegram/throttle';

describe('waitMs', () => {
  const now = 1_000_000;

  it('sends straight away when nothing went out recently', () => {
    expect(waitMs([], now)).toBe(0);
    expect(waitMs([now - 120_000], now)).toBe(0);
  });

  it('keeps sends a second apart', () => {
    expect(waitMs([now - 400], now)).toBe(600);
  });

  it('allows 20 a minute', () => {
    const twenty = Array.from({ length: 20 }, (_, i) => now - 30_000 + i * 1000);
    // The oldest of the last 20 was 30 s ago: wait the other 30 s.
    expect(waitMs(twenty, now)).toBe(30_000);
  });
});

describe('ChatThrottle', () => {
  it('runs each chat in order and spaces the sends', async () => {
    let clock = 0;
    const waits: number[] = [];
    const throttle = new ChatThrottle(
      () => clock,
      async (ms) => {
        waits.push(ms);
        clock += ms;
      },
    );
    const order: string[] = [];
    await Promise.all([
      throttle.run(1, async () => order.push('a1')),
      throttle.run(1, async () => order.push('a2')),
      throttle.run(2, async () => order.push('b1')),
    ]);
    expect(order).toEqual(['a1', 'b1', 'a2']);
    expect(waits).toEqual([1000]);
  });

  it('keeps going after a failed send', async () => {
    const throttle = new ChatThrottle(() => 0, async () => undefined);
    await expect(throttle.run(1, async () => Promise.reject(new Error('nope')))).rejects.toThrow('nope');
    await expect(throttle.run(1, async () => 'ok')).resolves.toBe('ok');
  });
});

describe('parseTelegramLinks', () => {
  it('reads business=group pairs', () => {
    expect([...parseTelegramLinks(' bluebird-cafe=-1001, abenezer=-1002 ')]).toEqual([
      ['bluebird-cafe', -1001],
      ['abenezer', -1002],
    ]);
    expect(parseTelegramLinks(undefined).size).toBe(0);
  });

  it('rejects a malformed pair', () => {
    expect(() => parseTelegramLinks('cafe:-1001')).toThrow('should look like business-id=123456789');
  });
});
