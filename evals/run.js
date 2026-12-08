// Evals for the matcher: hand-labelled tricky cases, scored on whether each lands in the right grade.
// These cases are illustrative. Replace or add to them with real tricky tracks from the first library run.
// Run with `npm run evals`. No model is called yet, so this costs nothing.
import { readFile } from 'node:fs/promises';
import { gradeCandidate } from '../src/matcher.js';

const cases = JSON.parse(await readFile(new URL('./cases.json', import.meta.url)));
let passed = 0;
for (const c of cases) {
  const { grade, reason } = gradeCandidate(c.source, c.candidate);
  const ok = grade === c.expected;
  passed += ok ? 1 : 0;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${c.id}: expected ${c.expected}, got ${grade} (${reason})`);
}
console.log(`\n${passed}/${cases.length} passed`);
process.exitCode = passed === cases.length ? 0 : 1;
