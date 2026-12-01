/**
 * Turning what people type into comparable words: lowercase, contractions
 * spelled out, chat shorthand expanded, typos fixed against known words.
 * Plain code, no model.
 */

const COMPOUNDS: Array<[RegExp, string]> = [
  [/\bwi-?fi\b/g, 'wifi'],
  [/\bwalk-?ins?\b/g, 'walk in'],
  [/\bcheck-?in\b/g, 'check in'],
  [/\bcheck-?out\b/g, 'check out'],
  [/\be-?mail\b/g, 'email'],
  [/\btake-?away\b/g, 'takeaway'],
  [/\btake-?out\b/g, 'takeout'],
  [/\bpick-?up\b/g, 'pickup'],
  [/\bre-?schedule\b/g, 'reschedule'],
  [/\bfull-?time\b/g, 'full time'],
  [/\bpart-?time\b/g, 'part time'],
  [/\bstep-?free\b/g, 'step free'],
  [/\bcheck-?ups?\b/g, 'checkup'],
];

const CONTRACTIONS: Array<[RegExp, string]> = [
  [/\bwon't\b/g, 'will not'],
  [/\bcan't\b/g, 'can not'],
  [/n't\b/g, ' not'],
  [/\bi'm\b/g, 'i am'],
  [/\blet's\b/g, 'let us'],
  [/'re\b/g, ' are'],
  [/'ve\b/g, ' have'],
  [/'ll\b/g, ' will'],
  [/'d\b/g, ' would'],
  [/\b(what|where|when|how|who|it|that|there|here|he|she)'s\b/g, '$1 is'],
  [/'s\b/g, ''], // today's -> today, king's -> king
];

const SHORTHAND: Record<string, string> = {
  u: 'you', ur: 'your', r: 'are', pls: 'please', plz: 'please', thx: 'thanks', tnx: 'thanks', ty: 'thanks',
  wat: 'what', wot: 'what', wats: 'what is', whats: 'what is', wheres: 'where is', hows: 'how is', whens: 'when is',
  tmrw: 'tomorrow', tmr: 'tomorrow', tmrrw: 'tomorrow', '2day': 'today', '2moro': 'tomorrow', '2morrow': 'tomorrow',
  tdy: 'today', tonite: 'tonight', nite: 'night', wknd: 'weekend',
  hrs: 'hours', hr: 'hour', mins: 'minutes', appt: 'appointment', addr: 'address', info: 'information',
  rn: 'right now', wanna: 'want to', gonna: 'going to', gotta: 'got to',
  dont: 'do not', doesnt: 'does not', cant: 'can not', wont: 'will not', isnt: 'is not', arent: 'are not',
  im: 'i am', ive: 'i have', youre: 'you are', thru: 'through', cuz: 'because', bc: 'because', ppl: 'people',
  okay: 'ok', k: 'ok', kk: 'ok', yep: 'yes', yeah: 'yes', yup: 'yes', nope: 'no', nah: 'no',
  hiya: 'hi', heya: 'hey', hii: 'hi', hiii: 'hi', helo: 'hello', hallo: 'hello',
  resume: 'resume', insta: 'instagram', ig: 'instagram', whatsap: 'whatsapp', wa: 'whatsapp',
};

/** Words that carry no meaning for matching. Question words that do (where, when, how much) stay. */
const STOP = new Set(
  (
    'a an the is are am was were be been being do does did doing done have has had having ' +
    'i me my mine myself we us our ours you your yours yourself he him his she her it its they them their ' +
    'this that these those here to of in on at for from by with about as into onto than then so and or but if ' +
    'also just please can could would should will shall may might must any anything some something everything ' +
    'every all make hi hello hey yo thanks thank ok yes no not very really quite what which who whom whose why how ' +
    'guys folks mate lol um uh hmm well like know tell let want wanted wondering wonder need question quick ' +
    'kindly maybe perhaps possibly actually exactly one bit lot sir madam dear directly personally'
  ).split(' '),
);

export function isStop(word: string): boolean {
  return STOP.has(word);
}

/** Lowercase, accents and punctuation off, contractions and shorthand spelled out. */
export function normalize(text: string): string {
  let s = text.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
  s = s.replace(/[‘’ʼ`]/g, "'").replace(/&/g, ' and ');
  for (const [re, to] of COMPOUNDS) s = s.replace(re, to);
  for (const [re, to] of CONTRACTIONS) s = s.replace(re, to);
  const words = s
    .replace(/[^a-z0-9'\s]/g, ' ')
    .replace(/'/g, '')
    .split(/\s+/)
    .filter(Boolean)
    .flatMap((w) => (SHORTHAND[w] ?? w).split(' '));
  return words.join(' ');
}

export function tokenize(normalized: string): string[] {
  return normalized ? normalized.split(' ') : [];
}

/** A light suffix stripper, so "opening", "opens" and "opened" all become "open". */
export function stem(word: string): string {
  let w = word;
  if (w.length <= 3) return w;
  if (w.endsWith('ies') && w.length > 4) w = w.slice(0, -3) + 'y';
  else if (w.endsWith('sses')) w = w.slice(0, -2);
  else if (w.endsWith('s') && !/(ss|us|is)$/.test(w)) w = w.slice(0, -1);
  if (w.endsWith('ing') && w.length > 5) w = w.slice(0, -3);
  else if (w.endsWith('ed') && w.length > 4) w = w.slice(0, -2);
  if (/([b-df-hj-np-tv-z])\1$/.test(w) && !/(ll|ss|zz)$/.test(w)) w = w.slice(0, -1);
  if (w.endsWith('e') && w.length > 3) w = w.slice(0, -1);
  return w;
}

/** Optimal string alignment distance, giving up once it passes `max`. */
export function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const rows: number[][] = [];
  for (let i = 0; i <= a.length; i++) {
    rows.push(new Array<number>(b.length + 1).fill(0));
    rows[i][0] = i;
  }
  for (let j = 0; j <= b.length; j++) rows[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    let rowMin = Infinity;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let d = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, rows[i - 2][j - 2] + 1);
      rows[i][j] = d;
      rowMin = Math.min(rowMin, d);
    }
    if (rowMin > max) return max + 1;
  }
  return rows[a.length][b.length];
}

/**
 * Fixes typos against words the business knows ("delivry" -> "delivery").
 * Short words are left alone, and the first letter must match: people rarely
 * get that one wrong, and it stops unknown words being "fixed" into others.
 */
export function correct(words: string[], vocab: ReadonlySet<string>): string[] {
  return words.map((w) => {
    if (w.length < 4 || vocab.has(w) || isStop(w) || /\d/.test(w)) return w;
    const max = w.length >= 8 ? 2 : 1;
    let best = w;
    let bestDistance = max + 1;
    for (const v of vocab) {
      if (v[0] !== w[0] || Math.abs(v.length - w.length) > max || v.length < 4) continue;
      const d = distance(w, v, max);
      if (d < bestDistance) {
        best = v;
        bestDistance = d;
      }
    }
    return best;
  });
}

/** Stemmed, meaningful words only. */
export function contentWords(words: string[]): string[] {
  return words.filter((w) => !isStop(w)).map(stem);
}
