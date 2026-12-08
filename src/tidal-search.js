// Diagnostic: runs one Tidal text search and prints what comes back.
// Usage: DEBUG=1 npm run tidal:search -- "Velvet Night Sienna Rose"
import { loadEnv, need } from './env.js';
import { createTidalClient } from './tidal.js';

loadEnv();
const query = process.argv.slice(2).join(' ');
if (!query) { console.error('Give a search query'); process.exit(1); }
const tidal = createTidalClient({ clientId: need('TIDAL_CLIENT_ID'), clientSecret: need('TIDAL_CLIENT_SECRET'), countryCode: process.env.COUNTRY_CODE || 'GB' });
try {
  const tracks = await tidal.search(query);
  console.log(`${tracks.length} tracks:`);
  for (const t of tracks) console.log(`- ${t.title} | ${t.artists.join(', ')} | ${t.durationMs}ms | ${t.isrc}`);
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
}
