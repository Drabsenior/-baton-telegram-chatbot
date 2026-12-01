import { Injectable, NotFoundException } from '@nestjs/common';
import { DEMO_BUSINESSES } from './demo';
import { Business } from './types';

/** The businesses this server answers for. In memory for now: the two demos. */
@Injectable()
export class BusinessesService {
  private readonly businesses = new Map(DEMO_BUSINESSES.map((b) => [b.id, structuredClone(b)]));

  get(id: string): Business {
    const b = this.businesses.get(id);
    if (!b) throw new NotFoundException(`No business called "${id}".`);
    return b;
  }

  all(): Business[] {
    return [...this.businesses.values()];
  }
}
