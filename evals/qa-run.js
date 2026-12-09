// Evals for the Q&A: do answers stick to the sourced facts, cite them, and say so when there is no fact?
// This calls the model and costs money (about 30p for all cases on the default model), so it never runs in CI.
//   npm run evals:qa -- --yes        call the model, save raw responses, grade
//   npm run evals:qa -- --regrade    grade the saved responses again, no model call
//   npm run evals:qa -- --yes --limit 3
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { loadEnv } from '../src/env.js';
import { ask, factsFromFactors, readResponse, createClient, numbersIn } from '../src/qa.js';
import { createBudget } from '../src/ai-budget.js';

loadEnv();
const args = process.argv.slice(2);
const limit = args.includes('--limit') ? Number(args[args.indexOf('--limit') + 1]) : Infinity;
const RAW = process.env.QA_RAW || 'data/qa-eval-raw.json';
const cases = JSON.parse(await readFile(new URL('./qa-cases.json', import.meta.url))).slice(0, limit);
const facts = factsFromFactors(JSON.parse(await readFile('dashboard/factors.json', 'utf8')));

export function grade(c, r) {
  const fails = [];
  if (r.refused) fails.push('declined to answer');
  if (r.truncated) fails.push('cut off');
  // Must say so when facts are missing. Where facts exist, the answer must cite them (checked below);
  // noting a gap as well is allowed, as the prompt asks for that on partial answers.
  if (c.noFact && !r.noFact) fails.push('should have said there is no fact');
  const cited = r.cited.map((x) => x.id);
  for (const id of c.mustCite ?? []) if (!cited.includes(id)) fails.push(`did not cite ${id}`);
  // Numbers echoed from the question (such as a price it is asked to confirm) aren't made up.
  const madeUp = r.unsupportedNumbers.filter((n) => !numbersIn(c.question).includes(n));
  if (madeUp.length) fails.push(`numbers not in a cited fact: ${madeUp.join(', ')}`);
  for (const s of c.mustNotSay ?? []) if (r.answer.toLowerCase().includes(s.toLowerCase())) fails.push(`said "${s}"`);
  if (/\u2014/.test(r.answer)) fails.push('used an em dash');
  if (c.noFact === false && cited.length === 0) fails.push('answered without citing anything');
  return fails;
}

let raw = {};
if (args.includes('--regrade')) {
  raw = JSON.parse(await readFile(RAW, 'utf8'));
} else if (args.includes('--yes')) {
  const client = createClient();
  const budget = createBudget();
  try { raw = JSON.parse(await readFile(RAW, 'utf8')); } catch {}
  for (const c of cases) {
    const r = await ask(c.question, { facts, client, budget, model: process.env.QA_MODEL || undefined });
    raw[c.id] = { question: c.question, model: r.model, usd: r.usd, response: r.raw };
    await mkdir('data', { recursive: true });
    await writeFile(RAW, JSON.stringify(raw, null, 2)); // saved after each case
  }
} else {
  console.log(`This calls the model ${cases.length} times (about ${Math.round(cases.length * 2)}p). Run with --yes to go ahead, or --regrade to re-grade saved responses.`);
  process.exit(0);
}

let passed = 0, usd = 0;
for (const c of cases) {
  if (!raw[c.id]) { console.log(`SKIP ${c.id}: no saved response`); continue; }
  usd += raw[c.id].usd ?? 0;
  const r = readResponse(raw[c.id].response, facts);
  const fails = grade(c, r);
  passed += fails.length ? 0 : 1;
  console.log(`${fails.length ? 'FAIL' : 'PASS'} ${c.id}${fails.length ? `: ${fails.join('; ')}` : ''}`);
  if (fails.length || args.includes('--verbose')) console.log(`     ${r.answer.replace(/\n/g, ' ')}`);
}
console.log(`\n${passed}/${cases.length} passed (${Math.round((passed / cases.length) * 100)}%). Model spend for these responses: about £${(usd / 1.25).toFixed(2)}.`);
process.exitCode = passed === cases.length ? 0 : 1;
