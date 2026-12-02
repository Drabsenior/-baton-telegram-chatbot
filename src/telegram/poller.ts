import { Inject, Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { TELEGRAM } from '../tokens';
import { TelegramRelay } from './relay';
import type { TelegramApi } from './types';

/**
 * Fetches updates from Telegram by long polling: no public URL needed, so it
 * works on a laptop. (A webhook is the production alternative.)
 */
@Injectable()
export class TelegramPoller implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('Telegram');
  private running = false;
  private controller?: AbortController;

  constructor(
    @Inject(TELEGRAM) private readonly tg: TelegramApi | null,
    @Inject(TelegramRelay) private readonly relay: TelegramRelay,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.tg) {
      this.logger.log('Telegram is off. Set TELEGRAM_BOT_TOKEN in .env to turn it on.');
      return;
    }
    if (process.env.BATON_TELEGRAM_POLLING === 'off') return;
    this.running = true;
    void this.loop(this.tg);
  }

  onApplicationShutdown(): void {
    this.running = false;
    this.controller?.abort();
  }

  private async loop(tg: TelegramApi): Promise<void> {
    try {
      const me = await tg.getMe();
      this.logger.log(`Connected as @${me.username}. Listening for messages.`);
      await this.relay.checkChats();
    } catch (e) {
      this.logger.warn(`Couldn't check the bot: ${(e as Error).message}`);
    }
    let offset = 0;
    while (this.running) {
      this.controller = new AbortController();
      try {
        const updates = await tg.getUpdates(offset, 30, this.controller.signal);
        for (const u of updates) {
          offset = u.update_id + 1;
          await this.relay.onUpdate(u).catch((e: Error) => this.logger.warn(e.message));
        }
      } catch (e) {
        if (!this.running) break;
        this.logger.warn(`Polling failed, retrying in 5 s: ${(e as Error).message}`);
        await new Promise((r) => setTimeout(r, 5000));
      }
    }
  }
}
