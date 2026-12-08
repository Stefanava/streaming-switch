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
const report = await compareLibrary(library, tidal, { onProgress: (n, total) => process.stdout.write(`\rChecked ${n}/${total}`) });
report.library = { liked: library.liked.length, playlists: library.playlists.map((p) => ({ name: p.name, owned: p.owned, count: p.tracks.length })) };
await writeFile('data/results.json', JSON.stringify(report, null, 2));
console.log(`\nSaved data/results.json:`, report.counts);
