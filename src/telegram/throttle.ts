/**
 * Telegram allows a bot about 20 messages a minute in one group, and roughly
 * one a second. This keeps each group's messages in order and under both.
 */

const MINUTE = 60_000;

/** How long to wait before the next send, given when the last ones went out. */
export function waitMs(sent: readonly number[], now: number, perMinute = 20, gapMs = 1000): number {
  const recent = sent.filter((t) => now - t < MINUTE);
  let wait = 0;
  if (recent.length) wait = Math.max(wait, recent[recent.length - 1] + gapMs - now);
  if (recent.length >= perMinute) wait = Math.max(wait, recent[recent.length - perMinute] + MINUTE - now);
  return Math.max(0, wait);
}

export class ChatThrottle {
  private readonly sent = new Map<number, number[]>();
  private readonly queues = new Map<number, Promise<unknown>>();

  constructor(
    private readonly now: () => number = Date.now,
    private readonly sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  ) {}

  /** Runs `task` for this chat once there's room, after everything queued before it. */
  run<T>(chatId: number, task: () => Promise<T>): Promise<T> {
    const before = this.queues.get(chatId) ?? Promise.resolve();
    const next = before
      .catch(() => undefined)
      .then(async () => {
        const times = this.sent.get(chatId) ?? [];
        const wait = waitMs(times, this.now());
        if (wait > 0) await this.sleep(wait);
        const t = this.now();
        this.sent.set(chatId, [...times.filter((x) => t - x < MINUTE), t]);
        return task();
      });
    this.queues.set(chatId, next);
    return next;
  }
}
