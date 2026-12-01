import { CORE, MODULES, questionsFor } from '../src/bank';
import { DEMO_BUSINESSES } from '../src/business/demo';
import { normalize } from '../src/matcher/text';

const types = Object.keys(MODULES) as Array<keyof typeof MODULES>;
const coreIds = new Set(CORE.map((q) => q.id));

describe('question bank', () => {
  it.each(types)('%s: ids are unique', (type) => {
    const ids = questionsFor(type).map((q) => q.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it.each(types)('%s: no two questions share a wording', (type) => {
    const seen = new Map<string, string>();
    const clashes: string[] = [];
    for (const q of questionsFor(type)) {
      for (const w of [q.question, ...q.variants].map(normalize)) {
        const other = seen.get(w);
        if (other && other !== q.id) clashes.push(`"${w}": ${other} and ${q.id}`);
        seen.set(w, q.id);
      }
    }
    expect(clashes).toEqual([]);
  });

  it.each(types)('%s: every question has a label, keywords and at least four wordings', (type) => {
    for (const q of questionsFor(type)) {
      expect({ id: q.id, ok: q.label.length > 0 && q.keywords.length > 0 && q.variants.length >= 4 }).toEqual({
        id: q.id,
        ok: true,
      });
    }
  });

  it('modules only exclude and extend real core questions', () => {
    for (const m of Object.values(MODULES)) {
      for (const id of [...(m.excludes ?? []), ...Object.keys(m.extend ?? {})]) {
        expect({ module: m.type, id, known: coreIds.has(id) }).toEqual({ module: m.type, id, known: true });
      }
    }
  });

  it('questions that always need a person say something first', () => {
    for (const type of types) {
      for (const q of questionsFor(type).filter((q) => q.kind === 'human')) {
        expect({ id: q.id, hasDefault: Boolean(q.defaultAnswer) }).toEqual({ id: q.id, hasDefault: true });
      }
    }
  });
});

describe('demo businesses', () => {
  it.each(DEMO_BUSINESSES.map((b) => [b.id, b] as const))('%s: answers and buttons point at real questions', (_, b) => {
    const ids = new Set(questionsFor(b.type).map((q) => q.id));
    const unknown = [...Object.keys(b.answers), ...(b.quickReplies ?? [])].filter((id) => !ids.has(id));
    expect(unknown).toEqual([]);
  });
});
