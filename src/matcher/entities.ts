import { Business, Offering } from '../business/types';
import { DAY_NAMES, localTime } from './time';
import { distance, normalize, stem, tokenize } from './text';

/** A day they asked about. */
export interface DayRef {
  /** Days from today: a real date, so closures apply. */
  offset?: number;
  /** A kind of day ("weekdays") rather than a date. 0 = Monday. */
  weekdays?: number[];
  label: string;
}

export type SlotType = 'item' | 'area' | 'day';

/** Where in the message a thing was found. `end` is exclusive. */
export interface Span {
  start: number;
  end: number;
  type: SlotType;
}

export interface Entities {
  items: Offering[];
  areas: string[];
  days: DayRef[];
  spans: Span[];
}

export const NO_ENTITIES: Entities = { items: [], areas: [], days: [], spans: [] };

const DAY_WORDS: Record<string, number> = {
  monday: 0, tuesday: 1, wednesday: 2, thursday: 3, friday: 4, saturday: 5, sunday: 6,
  mon: 0, tue: 1, tues: 1, thu: 3, thur: 3, thurs: 3, fri: 4,
};

/** Day words the bot recognises, for the typo fixer's vocabulary. */
export const DAY_VOCAB = [...Object.keys(DAY_WORDS), 'today', 'tonight', 'tomorrow', 'weekend', 'weekday', 'weekdays'];

interface Name<T> {
  value: T;
  stems: string[];
}

function names<T>(entries: Array<[T, string[]]>): Name<T>[] {
  return entries
    .flatMap(([value, labels]) => labels.map((l) => ({ value, stems: tokenize(normalize(l)).map(stem) })))
    .filter((n) => n.stems.length > 0)
    .sort((a, b) => b.stems.length - a.stems.length); // longest first: "chai latte" before "latte"
}

/**
 * Finds the business's own things (items, delivery areas) and days in a message.
 * A near-miss spelling counts only for longer words that aren't already words
 * the bot knows: "capucino" is a cappuccino, but "reach" is not React.
 */
export function findEntities(
  words: string[],
  business: Business,
  now: Date,
  known: { has(word: string): boolean } = new Set<string>(),
): Entities {
  const sameWord = (a: string, b: string) =>
    a === b || (a.length >= 6 && b.length >= 6 && !known.has(a) && distance(a, b, 1) <= 1);
  const stems = words.map(stem);
  const used = new Array<boolean>(words.length).fill(false);
  const spans: Span[] = [];
  const take = (start: number, end: number, type: SlotType) => {
    spans.push({ start, end, type });
    for (let i = start; i < end; i++) used[i] = true;
  };

  // Days
  const days: DayRef[] = [];
  const today = localTime(now, business.timeZone).day;
  words.forEach((w, i) => {
    const base = w in DAY_WORDS ? w : w.endsWith('s') && w.slice(0, -1) in DAY_WORDS ? w.slice(0, -1) : undefined;
    if (base !== undefined) {
      const d = DAY_WORDS[base];
      days.push({ offset: (d - today + 7) % 7, label: DAY_NAMES[d] });
    } else if (w === 'today' || w === 'tonight') {
      days.push({ offset: 0, label: 'Today' });
    } else if (w === 'tomorrow') {
      days.push({ offset: 1, label: 'Tomorrow' });
    } else if (w === 'weekend' || w === 'weekends') {
      days.push({ offset: (5 - today + 7) % 7, label: 'Saturday' }, { offset: (6 - today + 7) % 7, label: 'Sunday' });
    } else if (w === 'weekday' || w === 'weekdays') {
      days.push({ weekdays: [0, 1, 2, 3, 4], label: 'Weekdays' });
    } else {
      return;
    }
    take(i, i + 1, 'day');
  });

  const findAll = <T>(list: Name<T>[], type: SlotType): T[] => {
    const found: T[] = [];
    for (const n of list) {
      const len = n.stems.length;
      for (let i = 0; i + len <= stems.length; i++) {
        if (used.slice(i, i + len).some(Boolean)) continue;
        if (n.stems.every((s, j) => sameWord(stems[i + j], s))) {
          take(i, i + len, type);
          if (!found.includes(n.value)) found.push(n.value);
        }
      }
    }
    return found;
  };

  const items = findAll(
    names((business.offerings ?? []).map((o): [Offering, string[]] => [o, [o.name, ...(o.aliases ?? [])]])),
    'item',
  );
  const areas = findAll(
    names((business.delivery?.areas ?? []).map((a): [string, string[]] => [a, [a]])),
    'area',
  );

  return { items, areas, days, spans: spans.sort((a, b) => a.start - b.start) };
}

export function inSpan(e: Entities, index: number): Span | undefined {
  return e.spans.find((s) => index >= s.start && index < s.end);
}
