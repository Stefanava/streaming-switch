// Re-applies the current matcher to the candidates already saved in data/results.json, without calling any API.
// Use after changing matcher.js. It only re-grades the best candidate stored for each track.
// Usage: npm run regrade
import { readFile, writeFile } from 'node:fs/promises';
import { gradeCandidate } from './matcher.js';
import { uniqueTracks } from './compare.js';

const report = JSON.parse(await readFile('data/results.json', 'utf8'));
// Older results files lack the source length, so take it from the library.
const lengths = new Map(uniqueTracks(JSON.parse(await readFile('data/library.json', 'utf8'))).map((t) => [t.key, t.durationMs]));
let changed = 0;
for (const r of report.results) {
  if (!r.candidate || r.grade === 'exact') continue;
  r.durationMs ??= lengths.get(r.key);
  const { grade, reason } = gradeCandidate(r, r.candidate);
  if (grade !== r.grade) { console.log(`${r.title}: ${r.grade} -> ${grade}`); changed++; }
  Object.assign(r, { grade, reason });
}
report.counts = Object.fromEntries(['exact', 'likely', 'needs_review', 'missing'].map((g) => [g, report.results.filter((r) => r.grade === g).length]));
await writeFile('data/results.json', JSON.stringify(report, null, 2));
console.log(`${changed} changed. Now:`, report.counts);
