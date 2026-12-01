/**
 * How well the matcher understands questions it has never seen worded this way.
 *   npm run eval            real embedding model
 *   npm run eval -- --fake  word overlap only
 * Writes evals/reports/latest.md (or latest-fake.md).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { demoBusiness } from '../src/business/demo';
import { CASES, EvalCase } from '../evals/cases';
import { FakeEmbedder, LocalEmbedder } from '../src/matcher/embedder';
import { Matcher } from '../src/matcher/matcher';
import { ConversationState, Reply } from '../src/matcher/types';

type Outcome = 'correct' | 'clarified' | 'missed' | 'wrong';

/** A Wednesday morning: the café is open. */
const NOW = new Date('2026-12-02T10:00:00Z');

function got(r: Reply): string | undefined {
  if (r.via === 'smalltalk') return 'smalltalk';
  if (r.handoff === 'unknown_item') return 'unknown_item';
  if (r.handoff === 'no_match' && !r.questionId) return 'no_match';
  return r.questionId;
}

/**
 * correct   = the right answer (or the right question, handed to a person)
 * clarified = asked "Did you mean" and the right one was a button
 * missed    = handed to a person, or asked without the right button: costs a reply, says nothing wrong
 * wrong     = answered a different question: the one that must stay at zero
 */
function judge(r: Reply, expect: string[]): Outcome {
  const g = got(r);
  if (g && expect.includes(g)) return 'correct';
  if (expect.includes('no_match') && (g === 'unknown_item' || g === 'no_match')) return 'correct';
  if (r.type === 'clarify') return r.options?.some((o) => expect.includes(o.questionId)) ? 'clarified' : 'missed';
  if (g === 'no_match' || g === 'unknown_item') return 'missed';
  if (expect.includes('no_match') || expect.includes('unknown_item')) return 'wrong';
  return 'wrong';
}

async function main(): Promise<void> {
  const fake = process.argv.includes('--fake');
  const matcher = new Matcher(fake ? new FakeEmbedder() : new LocalEmbedder());
  const lines: string[] = [`# Matcher eval (${matcher.embedder.name})`, '', `Clock: ${NOW.toISOString()}`, ''];
  const totals: Record<Outcome, number> = { correct: 0, clarified: 0, missed: 0, wrong: 0 };
  const started = Date.now();

  for (const [id, cases] of Object.entries(CASES)) {
    const business = demoBusiness(id)!;
    const counts: Record<Outcome, number> = { correct: 0, clarified: 0, missed: 0, wrong: 0 };
    const misses: string[] = [];
    for (const c of cases as EvalCase[]) {
      const state: ConversationState = {};
      const says = Array.isArray(c.say) ? c.say : [c.say];
      let reply!: Reply;
      for (const s of says) reply = await matcher.reply(business, state, s, NOW);
      const outcome = judge(reply, c.expect);
      counts[outcome]++;
      totals[outcome]++;
      if (outcome !== 'correct') {
        const top = (reply.scores ?? []).map((s) => `${s.id} ${s.score.toFixed(2)}`).join(', ') +
          (reply.novelty !== undefined ? ` · unfamiliar ${reply.novelty.toFixed(2)}` : '');
        const options = reply.options ? ` [${reply.options.map((o) => o.questionId).join(', ')}]` : '';
        misses.push(`| ${outcome} | ${says.join(' → ')} | ${c.expect.join(' / ')} | ${got(reply) ?? reply.type}${options} | ${top} |`);
      }
    }
    const n = cases.length;
    const pct = (x: number) => `${Math.round((x / n) * 100)}%`;
    lines.push(
      `## ${business.name} (${n} cases)`,
      '',
      `Correct ${counts.correct} (${pct(counts.correct)}) · clarified ${counts.clarified} · missed ${counts.missed} · **wrong ${counts.wrong}**`,
      '',
    );
    if (misses.length) {
      lines.push('| Outcome | Message | Expected | Got | Top scores |', '|---|---|---|---|---|', ...misses, '');
    }
    console.log(`${business.name}: ${counts.correct}/${n} correct, ${counts.clarified} clarified, ${counts.missed} missed, ${counts.wrong} wrong`);
  }

  const all = Object.values(totals).reduce((a, b) => a + b, 0);
  const summary = `All: ${totals.correct}/${all} correct, ${totals.clarified} clarified, ${totals.missed} missed, ${totals.wrong} wrong (${((Date.now() - started) / 1000).toFixed(1)}s)`;
  console.log(summary);
  lines.splice(4, 0, `**${summary}**`, '');
  const dir = join(__dirname, '..', 'evals', 'reports');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, fake ? 'latest-fake.md' : 'latest.md'), lines.join('\n'));
}

void main();
