import { AnswerKind, BankQuestion, questionsFor } from '../bank';
import { Business, CustomQa } from '../business/types';
import { Embedder } from './embedder';
import { DAY_VOCAB, SlotType } from './entities';
import { contentWords, normalize, tokenize } from './text';

export const SLOT_TOKEN: Record<SlotType, string> = { item: 'slotitem', area: 'slotarea', day: 'slotday' };

/** One answerable question, with everything needed to match messages to it. */
export interface Candidate {
  id: string;
  label: string;
  question: string;
  kind: AnswerKind;
  group?: string;
  bank?: BankQuestion;
  custom?: CustomQa;
  /** Wordings, with {item}/{area}/{day} slots. */
  phrases: string[];
  /** Stemmed meaningful words from the wordings and keywords. */
  terms: Set<string>;
  /** One vector per wording. */
  vectors: Float32Array[];
}

/** Words that appear in a wording, with slots as their own tokens. */
function termsOf(text: string): string[] {
  const slotted = text.replace(/\{(item|area|day)\}/g, (_, s: SlotType) => ` ${SLOT_TOKEN[s]} `);
  return contentWords(tokenize(normalize(slotted)));
}

function surfaceWords(text: string): string[] {
  return tokenize(normalize(text.replace(/\{(item|area|day)\}/g, ' ')));
}

/**
 * Everything one business's bot can answer: its questions, their wordings
 * as vectors, and word weights. Built once per business and kept in memory.
 */
export class Knowledge {
  readonly idf = new Map<string, number>();
  maxIdf = 1;
  readonly vocab = new Set<string>();
  /** Stems of the business's name and who answers for it ("abenezer"). */
  readonly names: Set<string>;
  /** Stems of the business's own words (name, menu, areas): never "unfamiliar". */
  readonly neutral: Set<string>;

  private constructor(
    readonly business: Business,
    readonly candidates: Candidate[],
    private readonly embedder: Embedder,
  ) {
    const stems = (texts: string[]) => texts.flatMap((t) => contentWords(tokenize(normalize(t))));
    this.names = new Set(stems([business.name, business.team ?? '']));
    this.neutral = new Set([
      ...this.names,
      ...stems((business.offerings ?? []).flatMap((o) => [o.name, ...(o.aliases ?? [])])),
      ...stems(business.delivery?.areas ?? []),
    ]);
  }

  static async build(business: Business, embedder: Embedder): Promise<Knowledge> {
    const learned = business.learned ?? {};
    const candidates: Candidate[] = [];
    for (const b of questionsFor(business.type)) {
      const phrases = [b.question, ...b.variants, ...(learned[b.id] ?? [])];
      candidates.push({
        id: b.id,
        label: b.label,
        question: b.question,
        kind: b.kind,
        group: b.group,
        bank: b,
        phrases,
        terms: new Set([...phrases.flatMap(termsOf), ...b.keywords.flatMap(termsOf)]),
        vectors: [],
      });
    }
    for (const c of business.custom ?? []) {
      const phrases = [c.question, ...c.variants, ...(learned[c.id] ?? [])];
      candidates.push({
        id: c.id,
        label: c.label ?? `💬 ${c.question}`,
        question: c.question,
        kind: 'text',
        custom: c,
        phrases,
        terms: new Set(phrases.flatMap(termsOf)),
        vectors: [],
      });
    }

    const k = new Knowledge(business, candidates, embedder);
    const all = candidates.flatMap((c) => c.phrases.map((p) => k.sample(p)));
    const vectors = await embedder.embed(all);
    let n = 0;
    for (const c of candidates) c.vectors = c.phrases.map(() => vectors[n++]);
    k.refreshIdf();
    k.buildVocab();
    return k;
  }

  byId(id: string): Candidate | undefined {
    return this.candidates.find((c) => c.id === id);
  }

  /** The first question answered this way, e.g. the price list. */
  byKind(kind: AnswerKind): Candidate | undefined {
    return this.candidates.find((c) => c.kind === kind);
  }

  /** Teaches a question a new wording (from a "Did you mean" tap). */
  async addPhrase(id: string, text: string): Promise<void> {
    const c = this.byId(id);
    if (!c || c.phrases.includes(text)) return;
    const [vector] = await this.embedder.embed([this.sample(text)]);
    c.phrases.push(text);
    c.vectors.push(vector);
    for (const t of termsOf(text)) c.terms.add(t);
    for (const w of surfaceWords(text)) this.vocab.add(w);
    this.refreshIdf();
  }

  /** A wording with its slots filled with something real, for the embedding model. */
  private sample(text: string): string {
    return text
      .replace(/\{item\}/g, this.business.offerings?.[0]?.name ?? 'this')
      .replace(/\{area\}/g, this.business.delivery?.areas?.[0] ?? 'my area')
      .replace(/\{day\}/g, 'sunday');
  }

  private refreshIdf(): void {
    const n = this.candidates.length;
    const df = new Map<string, number>();
    for (const c of this.candidates) for (const t of c.terms) df.set(t, (df.get(t) ?? 0) + 1);
    this.idf.clear();
    for (const [t, d] of df) this.idf.set(t, Math.log(1 + (n - d + 0.5) / (d + 0.5)));
    this.maxIdf = Math.log(1 + (n + 0.5) / 0.5);
  }

  private buildVocab(): void {
    const b = this.business;
    const texts = [
      ...this.candidates.flatMap((c) => c.phrases),
      ...this.candidates.flatMap((c) => c.bank?.keywords ?? []),
      ...(b.offerings ?? []).flatMap((o) => [o.name, ...(o.aliases ?? [])]),
      ...(b.delivery?.areas ?? []),
      b.name,
      b.team ?? '',
      ...DAY_VOCAB,
      'what where when open close closed price prices menu address deliver delivery hours today tomorrow',
    ];
    for (const t of texts) for (const w of surfaceWords(t)) this.vocab.add(w);
  }
}
