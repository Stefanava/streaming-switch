// Ask a question about the platforms, answered only from the sourced facts.
// Usage: npm run ask -- "Which platform has higher audio quality?"
// Needs ANTHROPIC_API_KEY in .env. Each question costs about 2p on the default model; the monthly cap is AI_MONTHLY_CAP_GBP (default £5).
import { readFile } from 'node:fs/promises';
import { loadEnv } from './env.js';
import { ask, factsFromFactors, createClient, DISCLAIMER } from './qa.js';
import { createBudget } from './ai-budget.js';

loadEnv();
const question = process.argv.slice(2).join(' ');
const facts = factsFromFactors(JSON.parse(await readFile('dashboard/factors.json', 'utf8')));
const budget = createBudget();
try {
  const r = await ask(question, { facts, client: createClient(), budget, model: process.env.QA_MODEL || undefined });
  if (r.refused) console.log('The model declined to answer.');
  else console.log(`\n${r.answer}\n`);
  for (const c of r.cited) console.log(`  [${c.id}] ${c.source} (checked ${c.checked})`);
  console.log(`\n${DISCLAIMER}`);
  if (r.unsupportedNumbers.length) console.log(`\nWarning: these numbers are not in a cited fact: ${r.unsupportedNumbers.join(', ')}`);
  const s = await budget.status();
  console.log(`\n${r.model}, about £${((r.usd ?? 0) / 1.25).toFixed(3)}. This month: £${s.spentGbp.toFixed(2)} of £${s.capGbp} (${Math.round((s.spentGbp / s.capGbp) * 100)}%).`);
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
}
