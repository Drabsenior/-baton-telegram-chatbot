import { resolve } from 'node:path';
import { contentWords, normalize, tokenize } from './text';

/**
 * Turns sentences into vectors, so sentences that mean the same thing land
 * close together ("are you open late?" and "when do you close?").
 * Vectors are unit length, so a dot product is the cosine similarity.
 */
export interface Embedder {
  readonly name: string;
  embed(texts: string[]): Promise<Float32Array[]>;
}

export function dot(a: Float32Array, b: Float32Array): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

function unit(v: Float32Array): Float32Array {
  let n = 0;
  for (const x of v) n += x * x;
  n = Math.sqrt(n) || 1;
  for (let i = 0; i < v.length; i++) v[i] /= n;
  return v;
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Word overlap dressed up as a vector. For tests and offline work: no meaning, just shared words. */
export class FakeEmbedder implements Embedder {
  readonly name = 'fake';

  constructor(private readonly dimensions = 512) {}

  async embed(texts: string[]): Promise<Float32Array[]> {
    return texts.map((t) => {
      const v = new Float32Array(this.dimensions);
      for (const w of contentWords(tokenize(normalize(t)))) v[hash(w) % this.dimensions] += 1;
      return unit(v);
    });
  }
}

type Extractor = (texts: string[], options: object) => Promise<{ data: Float32Array; dims: number[] }>;
type PipelineFn = (task: string, model: string, options: object) => Promise<Extractor>;

/**
 * A small sentence-embedding model that runs on this machine's CPU.
 * Downloaded once (~23 MB) into .models/. No API, no per-message cost.
 */
export class LocalEmbedder implements Embedder {
  readonly name: string;
  private extractor?: Promise<Extractor>;

  constructor(private readonly options: { model?: string; cacheDir?: string; threads?: number } = {}) {
    this.name = options.model ?? 'Xenova/all-MiniLM-L6-v2';
  }

  private load(): Promise<Extractor> {
    this.extractor ??= (async () => {
      const transformers = await import('@huggingface/transformers');
      transformers.env.cacheDir = this.options.cacheDir ?? resolve(__dirname, '..', '..', '.models');
      const pipeline = transformers.pipeline as unknown as PipelineFn;
      return pipeline('feature-extraction', this.name, {
        dtype: 'q8',
        session_options: { intraOpNumThreads: this.options.threads ?? 2, interOpNumThreads: 1 },
      });
    })();
    this.extractor.catch(() => (this.extractor = undefined));
    return this.extractor;
  }

  async embed(texts: string[]): Promise<Float32Array[]> {
    if (!texts.length) return [];
    const extract = await this.load();
    const out: Float32Array[] = [];
    for (let i = 0; i < texts.length; i += 64) {
      const batch = texts.slice(i, i + 64);
      const tensor = await extract(batch, { pooling: 'mean', normalize: true });
      const dim = tensor.dims[tensor.dims.length - 1];
      for (let j = 0; j < batch.length; j++) out.push(tensor.data.slice(j * dim, (j + 1) * dim));
    }
    return out;
  }
}
