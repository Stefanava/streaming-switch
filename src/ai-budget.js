// Hard monthly cap on model spend, kept in a local ledger. A call is refused before it is sent
// if its worst case (all input plus the full output allowance) would take the month over the cap.
// This is a second line of defence: also set a spend limit on the API account itself.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { PRICES, MAX_TOKENS } from './qa.js';

// Pounds to dollars. Kept low on purpose so the dollar cap errs on the safe side.
const USD_PER_GBP = 1.25;

export class BudgetError extends Error {}

export function createBudget({ file = 'data/ai-spend.json', capGbp = Number(process.env.AI_MONTHLY_CAP_GBP ?? 5), now = () => new Date() } = {}) {
  const capUsd = capGbp * USD_PER_GBP;
  const month = () => now().toISOString().slice(0, 7);

  async function load() {
    try {
      const ledger = JSON.parse(await readFile(file, 'utf8'));
      return ledger.month === month() ? ledger : { month: month(), usd: 0, calls: 0 };
    } catch (err) {
      if (err.code === 'ENOENT') return { month: month(), usd: 0, calls: 0 };
      throw err;
    }
  }
  async function save(ledger) {
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, JSON.stringify(ledger, null, 2));
  }

  return {
    capGbp,
    async status() {
      const l = await load();
      return { month: l.month, spentGbp: l.usd / USD_PER_GBP, capGbp, calls: l.calls };
    },
    async reserve(model, request) {
      const p = PRICES[model];
      if (!p) throw new BudgetError(`No price known for ${model}, so it cannot be kept under the cap.`);
      // About 4 characters a token; doubled for safety.
      const inputTokens = (JSON.stringify(request).length / 4) * 2;
      const worstUsd = (inputTokens * p.input + MAX_TOKENS * p.output) / 1e6;
      const l = await load();
      if (l.usd + worstUsd > capUsd) {
        throw new BudgetError(`Monthly AI budget of £${capGbp} reached (£${(l.usd / USD_PER_GBP).toFixed(2)} spent in ${l.month}).`);
      }
    },
    async record(usd) {
      const l = await load();
      l.usd += usd;
      l.calls += 1;
      await save(l);
    },
  };
}
