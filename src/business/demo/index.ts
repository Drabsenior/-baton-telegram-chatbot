import { Business } from '../types';
import { abenezer } from './abenezer';
import { bluebirdCafe } from './bluebird-cafe';

export const DEMO_BUSINESSES: Business[] = [bluebirdCafe, abenezer];

/** A fresh copy, so learning in one place doesn't leak into another. */
export function demoBusiness(id: string): Business | undefined {
  const found = DEMO_BUSINESSES.find((b) => b.id === id);
  return found ? structuredClone(found) : undefined;
}
