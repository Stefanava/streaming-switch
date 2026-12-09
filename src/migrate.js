// Copies your library to Tidal: owned playlists, liked songs and saved albums. Add-only.
//
// npm run migrate                       dry run: works out what would be added, writes data/migration-plan.json
// npm run migrate -- --apply            does it (asks you to sign in to Tidal)
// npm run migrate -- --apply --playlist "Name"   one playlist only, to try it first
// npm run migrate -- --apply --only liked        just liked songs (or playlists, or albums)
//
// Uses your review decisions from data/review-decisions.json, which the dashboard saves as you make them.
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import crypto from 'node:crypto';
import { loadEnv, need } from './env.js';
import { createTidalClient } from './tidal.js';
import { buildPlan } from './migrate-plan.js';
import { gradeAlbum } from './album-match.js';
import { signIn, createTidalWriter } from './tidal-user.js';
import { applyPlan } from './migrate-apply.js';

loadEnv();
const arg = (name) => { const i = process.argv.indexOf(name); return i > -1 ? process.argv[i + 1] : null; };
const apply = process.argv.includes('--apply');
const only = arg('--only');
const onePlaylist = arg('--playlist');
const countryCode = process.env.COUNTRY_CODE || 'GB';
const readJson = async (f, fallback) => (existsSync(f) ? JSON.parse(await readFile(f, 'utf8')) : fallback);

const library = await readJson('data/library.json');
const results = await readJson('data/results.json');
if (!library || !results) throw new Error('Run npm run export:spotify and npm run compare:tidal first.');
const decisions = await readJson('data/review-decisions.json', {});
if (!existsSync('data/review-decisions.json')) console.log('No data/review-decisions.json, so "needs review" tracks are left out. Review them in the dashboard (npm run dashboard) to include the ones you accept.');

// Album lookups by barcode are saved, so a second run doesn't repeat them.
const ALBUMS = 'data/tidal-albums.json';
const albumMatches = await readJson(ALBUMS, {});
const toLookUp = (library.albums ?? []).filter((a) => a.upc && !(a.spotifyId in albumMatches));
if (toLookUp.length && (!only || only === 'albums')) {
  const tidal = createTidalClient({ clientId: need('TIDAL_CLIENT_ID'), clientSecret: need('TIDAL_CLIENT_SECRET'), countryCode });
  let n = 0;
  for (const a of toLookUp) {
    try {
      albumMatches[a.spotifyId] = (await tidal.albumsByBarcode(a.upc))[0]?.tidalId ?? null;
    } catch (err) {
      console.error(`\nAlbum "${a.title}": ${err.message.slice(0, 150)}`);
    }
    process.stdout.write(`\rLooking up saved albums on Tidal: ${++n}/${toLookUp.length}   `);
    if (n % 20 === 0) await writeFile(ALBUMS, JSON.stringify(albumMatches));
  }
  await writeFile(ALBUMS, JSON.stringify(albumMatches));
  console.log();
}

// Albums the barcode missed are searched by title and artist. Results are saved, and graded again each run.
const SEARCH = 'data/tidal-album-search.json';
const albumSearch = await readJson(SEARCH, {});
const toSearch = (library.albums ?? []).filter((a) => !albumMatches[a.spotifyId] && !(a.spotifyId in albumSearch));
if (toSearch.length && (!only || only === 'albums')) {
  const tidal = createTidalClient({ clientId: need('TIDAL_CLIENT_ID'), clientSecret: need('TIDAL_CLIENT_SECRET'), countryCode });
  let n = 0;
  for (const a of toSearch) {
    try {
      albumSearch[a.spotifyId] = { title: a.title, artists: a.artists, ...gradeAlbum(a, await tidal.searchAlbums(`${a.title} ${a.artists[0] ?? ''}`)) };
    } catch (err) {
      console.error(`\nAlbum search "${a.title}": ${err.message.slice(0, 150)}`);
    }
    process.stdout.write(`\rSearching Tidal for albums the barcode missed: ${++n}/${toSearch.length}   `);
  }
  await writeFile(SEARCH, JSON.stringify(albumSearch, null, 2));
  console.log();
}
const plan = buildPlan(library, results, decisions, albumMatches, albumSearch);
if (onePlaylist) {
  plan.playlists = plan.playlists.filter((p) => p.name === onePlaylist);
  if (!plan.playlists.length) throw new Error(`No owned playlist called "${onePlaylist}"`);
}
await writeFile('data/migration-plan.json', JSON.stringify(plan, null, 2));
const c = plan.counts;
const of = (n, skipped) => `${n} of ${n + skipped} (${n + skipped ? Math.round((n / (n + skipped)) * 100) : 0}%)`;
console.log(`Plan saved to data/migration-plan.json:
  Playlist tracks: ${of(c.playlistTracks, c.playlistTracksSkipped)}, across ${c.playlists} playlists
  Liked songs: ${of(c.liked, c.likedSkipped)}
  Saved albums: ${of(c.albums, c.albumsSkipped)}
  Not copied: ${plan.notCopied.playlists.length} playlists you follow but don't own, and ${plan.notCopied.artists} followed artists.`);

if (!apply) {
  console.log('\nDry run: nothing was changed. Add --apply to copy to Tidal (try --playlist "Name" first).');
  process.exit(0);
}

// Progress is saved after every request. If a part of the plan changes between runs, that part starts its
// batches again, which is safe: playlists skip duplicates, and items already in your collection are skipped.
const PROGRESS = 'data/migration-progress.json';
const hash = (x) => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const hashes = { playlists: hash(plan.playlists), liked: hash(plan.liked), albums: hash(plan.albums) };
const progress = await readJson(PROGRESS, {});
const before = progress.hashes ?? {};
if (before.playlists && before.playlists !== hashes.playlists) for (const p of Object.values(progress.playlists ?? {})) p.batchesDone = 0;
for (const k of ['liked', 'albums']) if (before[k] && before[k] !== hashes[k] && progress[k]) progress[k].batchesDone = 0;
delete progress.planHash;
progress.hashes = onePlaylist ? { ...before, liked: hashes.liked, albums: hashes.albums } : hashes;
const token = await signIn({ clientId: need('TIDAL_CLIENT_ID'), redirectUri: process.env.TIDAL_REDIRECT_URI || 'http://127.0.0.1:8889/callback' });
const writer = createTidalWriter({ token, countryCode });
await applyPlan(plan, writer, progress, (p) => writeFile(PROGRESS, JSON.stringify(p, null, 2)), { only: onePlaylist ? 'playlists' : only });
console.log('Done. New playlists are unlisted, so only you can find them until you change that in Tidal.');
