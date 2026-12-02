import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { DEMO_BUSINESSES } from './demo';
import { Business } from './types';

/** Reads "cafe=-1001234567890,abenezer=-1009876543210" (business id = Telegram group id). */
export function parseTelegramLinks(value: string | undefined): Map<string, number> {
  const links = new Map<string, number>();
  for (const pair of (value ?? '').split(',').map((p) => p.trim()).filter(Boolean)) {
    const match = /^([\w-]+)=(-?\d+)$/.exec(pair);
    if (!match) throw new Error(`BATON_TELEGRAM_LINKS: "${pair}" should look like business-id=123456789 (your chat id, from /id)`);
    links.set(match[1], Number(match[2]));
  }
  return links;
}

/** The businesses this server answers for. In memory for now: the two demos. */
@Injectable()
export class BusinessesService {
  private readonly logger = new Logger(BusinessesService.name);
  private readonly businesses = new Map(DEMO_BUSINESSES.map((b) => [b.id, structuredClone(b)]));

  constructor() {
    for (const [id, chatId] of parseTelegramLinks(process.env.BATON_TELEGRAM_LINKS)) {
      const b = this.businesses.get(id);
      if (b) b.telegram = { chatId };
      else this.logger.warn(`BATON_TELEGRAM_LINKS names "${id}", which isn't a business here.`);
    }
  }

  get(id: string): Business {
    const b = this.businesses.get(id);
    if (!b) throw new NotFoundException(`No business called "${id}".`);
    return b;
  }

  all(): Business[] {
    return [...this.businesses.values()];
  }

  /**
   * Rebuilds a business from its starting setup plus `change` (saved answers), keeping its Telegram
   * link and the wordings it learned from "Did you mean" taps. It's a new object, so the matcher
   * builds fresh knowledge for it.
   */
  update(id: string, change: (b: Business) => void): Business {
    const old = this.get(id);
    const fresh = structuredClone(DEMO_BUSINESSES.find((b) => b.id === id)!);
    fresh.telegram = old.telegram;
    fresh.learned = old.learned;
    change(fresh);
    this.businesses.set(id, fresh);
    return fresh;
  }
}
