// Compares data/library.json against Tidal's catalogue and writes data/results.json. Read-only.
// Usage: npm run compare:tidal
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { loadEnv, need } from './env.js';
import { createTidalClient } from './tidal.js';
import { compareLibrary } from './compare.js';

loadEnv();
const library = JSON.parse(await readFile('data/library.json', 'utf8'));
const tidal = createTidalClient({ clientId: need('TIDAL_CLIENT_ID'), clientSecret: need('TIDAL_CLIENT_SECRET'), countryCode: process.env.COUNTRY_CODE || 'GB' });
tidal.name = 'tidal';
const limitArg = process.argv.indexOf('--limit');
const limit = limitArg > -1 ? +process.argv[limitArg + 1] : Infinity;
const started = Date.now();
// Progress is saved as it goes, so an interrupted run picks up where it stopped. Delete it to start afresh.
// Tracks that errored are retried on the next run.
const PROGRESS = 'data/tidal-progress.json';
const done = existsSync(PROGRESS) && !Number.isFinite(limit) ? JSON.parse(await readFile(PROGRESS, 'utf8')) : {};
for (const k of Object.keys(done)) if (done[k].error) delete done[k];
if (Object.keys(done).length) console.log(`Resuming: ${Object.keys(done).length} tracks already checked.`);
let checkedNow = 0;
let sinceSave = 0;
console.log(`Checking ${Number.isFinite(limit) ? limit : 'all'} tracks against Tidal (${process.env.COUNTRY_CODE || 'GB'}). Set DEBUG=1 to see each request.`);
const report = await compareLibrary(library, tidal, {
  limit,
  done,
  onResult: async (r) => {
    done[r.key] = r;
    if (!Number.isFinite(limit) && ++sinceSave >= 20) { sinceSave = 0; await writeFile(PROGRESS, JSON.stringify(done)); }
  },
  onProgress: (n, total, reused) => {
    if (reused) return;
    const perTrack = (Date.now() - started) / ++checkedNow;
    process.stdout.write(`\rChecked ${n}/${total}, about ${Math.ceil(((total - n) * perTrack) / 60000)} min left   `);
  },
});
report.library = { liked: library.liked.length, playlists: library.playlists.map((p) => ({ name: p.name, owned: p.owned, count: p.tracks.length })) };
const out = Number.isFinite(limit) ? 'data/results-test.json' : 'data/results.json';
await writeFile(out, JSON.stringify(report, null, 2));
if (!Number.isFinite(limit)) await writeFile(PROGRESS, JSON.stringify(done));
console.log(`\nSaved ${out}:`, report.counts);
if (report.errors) console.log(`${report.errors} tracks couldn't be checked properly (marked in the dashboard). Run again to retry just those.`);
