/** Opening hours in the business's own time zone. */

export type DayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';
export const DAY_KEYS: DayKey[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
export const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const DAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** "HH:MM" pairs per day. A close time before the open time runs past midnight. */
export type WeeklyHours = Partial<Record<DayKey, Array<[string, string]>>>;

/** A date the business is shut, in its own time zone. */
export interface Closure {
  date: string; // YYYY-MM-DD
  label: string;
}

export interface LocalDay {
  date: string;
  /** 0 = Monday. */
  day: number;
}

export interface LocalTime extends LocalDay {
  minutes: number;
}

const WEEKDAY_INDEX: Record<string, number> = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };

export function localTime(now: Date, timeZone: string): LocalTime {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    day: WEEKDAY_INDEX[get('weekday')],
    minutes: Number(get('hour')) * 60 + Number(get('minute')),
  };
}

/** The local date `offset` days from now. */
export function localDay(now: Date, timeZone: string, offset: number): LocalDay {
  const { date, day } = localTime(new Date(now.getTime() + offset * 86_400_000), timeZone);
  return { date, day };
}

export function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + (m || 0);
}

/** 450 -> "7:30 am", 1080 -> "6 pm", 720 -> "12 pm". */
export function formatTime(minutes: number): string {
  const m = ((minutes % 1440) + 1440) % 1440;
  const h24 = Math.floor(m / 60);
  const mm = m % 60;
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}${mm ? `:${String(mm).padStart(2, '0')}` : ''} ${h24 < 12 ? 'am' : 'pm'}`;
}

export function formatRanges(ranges: Array<[string, string]> | undefined): string | undefined {
  if (!ranges?.length) return undefined;
  return ranges.map(([a, b]) => `${formatTime(toMinutes(a))}–${formatTime(toMinutes(b))}`).join(', ');
}

/** "Mon–Fri 7:30 am–6 pm · Sat 8:30 am–5 pm · Sun closed" */
export function weeklySummary(hours: WeeklyHours): string {
  const texts = DAY_KEYS.map((k) => formatRanges(hours[k]) ?? 'closed');
  const groups: string[] = [];
  let start = 0;
  for (let i = 1; i <= 7; i++) {
    if (i === 7 || texts[i] !== texts[start]) {
      const span = i - 1 === start ? DAY_SHORT[start] : `${DAY_SHORT[start]}–${DAY_SHORT[i - 1]}`;
      groups.push(`${span} ${texts[start]}`);
      start = i;
    }
  }
  return groups.join(' · ');
}

export function closureOn(closures: Closure[] | undefined, date: string): Closure | undefined {
  return closures?.find((c) => c.date === date);
}

export type OpenStatus =
  | { open: true; until: number }
  | { open: false; closedToday?: Closure; next?: { offset: number; day: number; at: number } };

/** Is it open right now, and if not, when does it open next? */
export function openStatus(hours: WeeklyHours, closures: Closure[] | undefined, timeZone: string, now: Date): OpenStatus {
  const today = localTime(now, timeZone);
  const closedToday = closureOn(closures, today.date);
  const rangesFor = (day: number) => (hours[DAY_KEYS[day]] ?? []).map(([a, b]) => [toMinutes(a), toMinutes(b)] as const);

  if (!closedToday) {
    for (const [open, close] of rangesFor(today.day)) {
      const end = close <= open ? close + 1440 : close;
      if (today.minutes >= open && today.minutes < end) return { open: true, until: end };
    }
  }
  // Still inside yesterday's late-night opening?
  const yesterday = localDay(now, timeZone, -1);
  if (!closureOn(closures, yesterday.date)) {
    for (const [open, close] of rangesFor(yesterday.day)) {
      if (close <= open && today.minutes < close) return { open: true, until: close };
    }
  }

  for (let offset = 0; offset <= 7; offset++) {
    const d = offset === 0 ? today : localDay(now, timeZone, offset);
    if (closureOn(closures, d.date)) continue;
    const later = rangesFor(d.day)
      .map(([open]) => open)
      .filter((open) => offset > 0 || open > today.minutes)
      .sort((a, b) => a - b);
    if (later.length) return { open: false, closedToday, next: { offset, day: d.day, at: later[0] } };
  }
  return { open: false, closedToday };
}

/** "today", "tomorrow" or "on Monday". */
export function whenWord(offset: number, day: number): string {
  if (offset === 0) return 'today';
  if (offset === 1) return 'tomorrow';
  return `on ${DAY_NAMES[day]}`;
}
