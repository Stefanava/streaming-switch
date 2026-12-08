// Compares data/library.json against Tidal's catalogue and writes data/results.json. Read-only.
// Usage: npm run compare:tidal
import { readFile, writeFile } from 'node:fs/promises';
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
console.log(`Checking ${Number.isFinite(limit) ? limit : 'all'} tracks against Tidal (${process.env.COUNTRY_CODE || 'GB'}). Set DEBUG=1 to see each request.`);
const report = await compareLibrary(library, tidal, {
  limit,
  onProgress: (n, total) => {
    const perTrack = (Date.now() - started) / n;
    process.stdout.write(`\rChecked ${n}/${total}, about ${Math.ceil(((total - n) * perTrack) / 60000)} min left   `);
  },
});
report.library = { liked: library.liked.length, playlists: library.playlists.map((p) => ({ name: p.name, owned: p.owned, count: p.tracks.length })) };
const out = Number.isFinite(limit) ? 'data/results-test.json' : 'data/results.json';
await writeFile(out, JSON.stringify(report, null, 2));
console.log(`\nSaved ${out}:`, report.counts);
