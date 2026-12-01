/**
 * Chat with a demo business in the terminal.
 *   npm run ask                                  the café, interactive
 *   npm run ask -- abenezer                      Abenezer's assistant
 *   npm run ask -- bluebird-cafe "open now?"     one question
 *   add --fake to skip the embedding model
 * Type a number to tap a button.
 */
import { createInterface } from 'node:readline/promises';
import { DEMO_BUSINESSES, demoBusiness } from '../src/business/demo';
import { FakeEmbedder, LocalEmbedder } from '../src/matcher/embedder';
import { Matcher } from '../src/matcher/matcher';
import { ConversationState, Option, Reply } from '../src/matcher/types';

function show(r: Reply): void {
  console.log(`\n🤖 ${r.text.replace(/\n/g, '\n   ')}`);
  if (r.options?.length) console.log(`   ${r.options.map((o, i) => `[${i + 1}] ${o.label}`).join('  ')}`);
  const tags = [r.type, r.questionId, r.handoff && `→ person (${r.handoff})`, r.via].filter(Boolean).join(' · ');
  console.log(`   ${tags}`);
  if (r.scores?.length) {
    console.log(`   ${r.scores.map((s) => `${s.id} ${s.score.toFixed(2)} (meaning ${s.semantic.toFixed(2)}, words ${s.keyword.toFixed(2)})`).join(' | ')}`);
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2).filter((a) => a !== '--fake');
  const id = args[0] ?? 'bluebird-cafe';
  const business = demoBusiness(id);
  if (!business) {
    console.error(`No business "${id}". Try: ${DEMO_BUSINESSES.map((b) => b.id).join(', ')}`);
    process.exit(1);
  }
  const matcher = new Matcher(process.argv.includes('--fake') ? new FakeEmbedder() : new LocalEmbedder());
  const state: ConversationState = {};

  const question = args.slice(1).join(' ');
  if (question) {
    show(await matcher.reply(business, state, question, new Date()));
    return;
  }

  console.log(`Chatting with ${business.name}. Type a question, a number to tap a button, or "quit".`);
  let reply = await matcher.greet(business);
  show(reply);
  let options: Option[] = reply.options ?? [];
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  for (;;) {
    const line = (await rl.question('\n👤 ')).trim();
    if (!line) continue;
    if (line === 'quit' || line === 'exit') break;
    const tapped = /^\d+$/.test(line) ? options[Number(line) - 1] : undefined;
    reply = tapped
      ? await matcher.choose(business, state, tapped.questionId, new Date())
      : await matcher.reply(business, state, line, new Date());
    show(reply);
    options = reply.options ?? [];
  }
  rl.close();
}

void main();
