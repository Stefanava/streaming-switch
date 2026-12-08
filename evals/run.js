// Small eval runner. Fill in runCase() with the real model call, and score() with the check.
// Run when prompts or model settings change: `npm run evals`. It's manual in CI, because it costs money.
import { readFile } from 'node:fs/promises';

const cases = JSON.parse(await readFile(new URL('./cases.json', import.meta.url)));

async function runCase(c) {
  throw new Error('runCase not implemented: call the model with c.input');
}

function score(c, output) {
  return output.includes(c.expected);
}

let passed = 0;
for (const c of cases) {
  try {
    const output = await runCase(c);
    const ok = score(c, output);
    passed += ok ? 1 : 0;
    console.log(`${ok ? 'PASS' : 'FAIL'} ${c.id}`);
  } catch (err) {
    console.log(`ERROR ${c.id}: ${err.message}`);
  }
}
console.log(`${passed}/${cases.length} passed`);
process.exitCode = passed === cases.length ? 0 : 1;
