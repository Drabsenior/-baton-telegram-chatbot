import { html } from './types';

/** Someone's words in a quote box. Long ones fold, with a tap to expand. */
export function quote(text: string): string {
  return `<blockquote${text.length > 300 ? ' expandable' : ''}>${html(text)}</blockquote>`;
}

/**
 * A small card: a heading, then the words in a quote box, then any extras, each part a blank
 * line apart, so a run of messages from the one bot still reads cleanly.
 */
export function card(head: string, text: string, ...extra: string[]): string {
  return [head, quote(text), ...extra].join('\n\n');
}

/** On one line, cut to `max` characters. */
export function shorten(text: string, max = 60): string {
  const one = text.replace(/\s+/g, ' ').trim();
  return one.length <= max ? one : `${one.slice(0, max - 1)}…`;
}
