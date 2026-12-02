import { Business, OwnerAnswer } from '../business/types';
import { DayRef, Entities } from './entities';
import { Candidate } from './knowledge';
import {
  DAY_KEYS,
  DAY_NAMES,
  closureOn,
  formatRanges,
  formatTime,
  localDay,
  openStatus,
  weeklySummary,
  whenWord,
} from './time';
import { HandoffReason } from './types';

export interface Rendered {
  text: string;
  handoff?: HandoffReason;
  via: 'owner' | 'computed' | 'default';
}

/** A message asking for a phone number (cleaned up: lowercase, no punctuation). */
const PHONE = /\b(phone|number|call|mobile|cell|telephone|whatsapp)\b/;

export function teamOf(b: Business): string {
  return b.team ?? 'someone from the team';
}

function ownerAnswer(a: OwnerAnswer | undefined): { text?: string; handoff?: boolean } | undefined {
  return typeof a === 'string' ? { text: a } : a;
}

function listing(items: string[]): string {
  return items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

function lines(...parts: Array<string | false | undefined>): string {
  return parts.filter(Boolean).join('\n');
}

/**
 * The answer to one question, from the owner's words or worked out from their
 * data (hours, price list, delivery areas). Null when there is nothing to say yet.
 */
export function render(c: Candidate, b: Business, e: Entities, now: Date, asked = ''): Rendered | null {
  if (c.custom) return { text: c.custom.answer, via: 'owner' };
  const q = c.bank!;
  const owner = ownerAnswer(b.answers[q.id]);
  const fill = (s: string) => s.replace(/\{team\}/g, teamOf(b)).replace(/\{name\}/g, b.name);
  // The owner can switch a question's hand-off off by answering it themselves (handoff: false).
  const extraHandoff: HandoffReason | undefined = (owner?.handoff ?? q.handoff) ? 'needs_person' : undefined;

  const plain = (): Rendered | null => {
    const text = owner?.text ?? (q.defaultAnswer ? fill(q.defaultAnswer) : undefined);
    if (!text) return null;
    return { text, handoff: extraHandoff, via: owner?.text ? 'owner' : 'default' };
  };

  switch (q.kind) {
    case 'text':
      return plain();

    case 'human':
      // Quotes and rates go to a person, unless the owner taught the assistant an answer.
      if (owner?.text && owner.handoff === false && q.id !== 'talk_to_human') return { text: fill(owner.text), via: 'owner' };
      return {
        text: fill(owner?.text ?? q.defaultAnswer ?? "I'm getting {team} for you."),
        handoff: q.id === 'talk_to_human' ? 'asked_for_person' : 'needs_person',
        via: owner?.text ? 'owner' : 'default',
      };

    case 'hours':
    case 'open_now': {
      if (!b.hours) return plain();
      // "Open today?" is really "open now?": say so, and when it opens next.
      const justToday = e.days.length > 0 && e.days.every((d) => d.offset === 0);
      const text =
        q.kind === 'open_now' && (justToday || !e.days.length)
          ? openNow(b, now)
          : e.days.length
            ? dayHours(b, e.days, now)
            : `Our hours: ${weeklySummary(b.hours)}.`;
      return { text: lines(text, b.hoursNote), handoff: extraHandoff, via: 'computed' };
    }

    case 'prices': {
      const priced = (b.offerings ?? []).filter((o) => o.price);
      if (!priced.length) return plain();
      const asked = e.items.filter((i) => i.price);
      if (asked.length) {
        return {
          text: lines(...asked.map((i) => `${i.name}: ${i.price}${i.available === false ? ' (not available right now)' : ''}`)),
          via: 'computed',
        };
      }
      const list = priced.filter((o) => o.available !== false);
      const shown = list.slice(0, 12).map((o) => `• ${o.name}: ${o.price}`);
      return {
        text: lines(
          `Here's our ${b.offeringsLabel ?? 'price list'}:`,
          ...shown,
          list.length > 12 && `…and ${list.length - 12} more. Ask me about anything specific.`,
          owner?.text,
        ),
        via: 'computed',
      };
    }

    case 'offering': {
      if (!e.items.length) return null;
      const yes = b.templates?.offeringYes ?? 'Yes, we have {item}{details}.';
      const no = b.templates?.offeringNo ?? "Sorry, {item} isn't available right now.";
      return {
        text: lines(
          ...e.items.map((i) => {
            const details = [i.price, i.note].filter(Boolean).join(', ');
            return (i.available === false ? no : yes)
              .replace('{item}', i.name)
              .replace('{details}', details ? ` (${details})` : '');
          }),
        ),
        via: 'computed',
      };
    }

    case 'delivery': {
      const d = b.delivery;
      if (!d) return plain();
      if (!d.available) return { text: d.note ?? owner?.text ?? "Sorry, we don't deliver.", via: 'computed' };
      const head = e.areas.length
        ? `Yes, we deliver to ${listing(e.areas)}.`
        : d.areas?.length && !d.anywhere
          ? `We deliver to ${listing(d.areas)}.`
          : 'Yes, we deliver.';
      const cost = [d.fee && `Delivery costs ${d.fee}`, d.time && `takes about ${d.time}`].filter(Boolean).join(' and ');
      const detail = cost ? `${cost}${d.minimum ? ` (minimum order ${d.minimum})` : ''}.` : undefined;
      return { text: [head, detail, d.note].filter(Boolean).join(' '), via: 'computed' };
    }

    case 'location': {
      const p = b.place;
      if (!p) return plain();
      return { text: lines(`📍 ${p.address}`, p.directions, p.mapUrl && `Map: ${p.mapUrl}`, owner?.text), via: 'computed' };
    }

    case 'contact': {
      const c = b.contact;
      const found = c
        ? [
            c.phone && `📞 ${c.phone}`,
            c.email && `✉️ ${c.email}`,
            c.whatsapp && `💬 WhatsApp: ${c.whatsapp}`,
            c.telegram && `✈️ Telegram: ${c.telegram}`,
            c.instagram && `📸 Instagram: ${c.instagram}`,
            c.linkedin && `🔗 LinkedIn: ${c.linkedin}`,
            c.github && `💻 GitHub: ${c.github}`,
            c.website && `🌐 ${c.website}`,
          ].filter((x): x is string => Boolean(x))
        : [];
      if (!found.length) return plain();
      // Asked for a phone number there isn't: say so, rather than answer as if they'd asked something else.
      const noPhone = PHONE.test(asked) && !c?.phone && !c?.whatsapp;
      const head = noPhone ? `No phone number to share here, but here's how to reach ${b.team ?? 'us'}:` : `Here's how to reach ${b.team ?? 'us'}:`;
      return { text: lines(head, ...found, owner?.text), via: 'computed' };
    }
  }
}

function dayHours(b: Business, days: DayRef[], now: Date): string {
  const hours = b.hours!;
  const out = days.map((d) => {
    if (d.weekdays) {
      const texts = d.weekdays.map((i) => formatRanges(hours[DAY_KEYS[i]]) ?? 'closed');
      return new Set(texts).size === 1
        ? `${d.label}: ${texts[0]}`
        : lines(...d.weekdays.map((i, n) => `${DAY_NAMES[i]}: ${texts[n]}`));
    }
    const { date, day } = localDay(now, b.timeZone, d.offset!);
    const when = d.offset === 0 ? 'Today' : d.offset === 1 ? `Tomorrow (${DAY_NAMES[day]})` : `On ${DAY_NAMES[day]}`;
    const closure = closureOn(b.closures, date);
    if (closure) return `${when} we're closed for ${closure.label}.`;
    const ranges = formatRanges(hours[DAY_KEYS[day]]);
    return ranges ? `${when} we're open ${ranges}.` : `${when} we're closed.`;
  });
  return lines(...out);
}

function openNow(b: Business, now: Date): string {
  const s = openStatus(b.hours!, b.closures, b.timeZone, now);
  if (s.open) return `Yes, we're open now until ${formatTime(s.until)}.`;
  const closed = s.closedToday ? `We're closed today for ${s.closedToday.label}.` : "We're closed right now.";
  return s.next ? `${closed} We open again ${whenWord(s.next.offset, s.next.day)} at ${formatTime(s.next.at)}.` : closed;
}
