// Copies your library to Tidal: owned playlists, liked songs and saved albums. Add-only.
//
// npm run migrate                       dry run: works out what would be added, writes data/migration-plan.json
// npm run migrate -- --apply            does it (asks you to sign in to Tidal)
// npm run migrate -- --apply --playlist "Name"   one playlist only, to try it first
// npm run migrate -- --apply --only liked        just liked songs (or playlists, or albums)
// npm run migrate -- --apply --selection file.json   what the dashboard's Switch step chose
//
// Every --apply run saves a receipt of exactly what it added to data/switch-receipts.json, so it can be undone.
//
// Uses your review decisions from data/review-decisions.json, which the dashboard saves as you make them.
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import crypto from 'node:crypto';
import { loadEnv, need } from './env.js';
import { createTidalClient } from './tidal.js';
import { buildPlan, selectPlan, markMoved } from './migrate-plan.js';
import { readReceipts, writeReceipts } from './receipts.js';
import { gradeAlbum } from './album-match.js';
import { signIn, savedToken, existingPlaylists, createTidalWriter } from './tidal-user.js';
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
// Progress is saved after every request. If a part of the plan changes between runs, that part starts its
// batches again, which is safe: playlists skip duplicates, and items already in your collection are skipped.
const PROGRESS = 'data/migration-progress.json';
const hash = (x) => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const hashes = { liked: hash({ targetIds: plan.liked.targetIds, skipped: plan.liked.skipped }), albums: hash({ targetIds: plan.albums.targetIds, skipped: plan.albums.skipped }) };
const progress = await readJson(PROGRESS, {});
// Saved progress can be out of date, for example if you deleted the copied playlists in Tidal. If you're
// already signed in (or this run will sign in), check the playlists still exist and forget any that don't,
// so they're offered again and the next switch creates them afresh.
async function forgetDeletedPlaylists(token) {
  const states = Object.entries(progress.playlists ?? {}).filter(([, s]) => s.tidalId);
  if (!token || !states.length) return false;
  const found = await existingPlaylists(token, states.map(([, s]) => s.tidalId), { countryCode });
  const gone = states.filter(([, s]) => !found.has(s.tidalId));
  for (const [id] of gone) delete progress.playlists[id];
  if (gone.length) {
    await writeFile(PROGRESS, JSON.stringify(progress, null, 2));
    console.log(`${gone.length} copied playlists are no longer on Tidal, so they'll be copied again.`);
  }
  return true;
}
plan.checkedLive = await forgetDeletedPlaylists(await savedToken({ clientId: need('TIDAL_CLIENT_ID') }).catch(() => null)).catch((err) => { console.error(`Couldn't check Tidal: ${err.message}`); return false; });
markMoved(plan, progress, { likedSame: progress.hashes?.liked === hashes.liked, albumsSame: progress.hashes?.albums === hashes.albums });
await writeFile('data/migration-plan.json', JSON.stringify(plan, null, 2));
const selectionFile = arg('--selection');
const selection = selectionFile ? JSON.parse(await readFile(selectionFile, 'utf8'))
  : onePlaylist ? { playlists: plan.playlists.filter((p) => p.name === onePlaylist).map((p) => p.spotifyId), liked: false, albums: false }
  : only ? { playlists: only === 'playlists' ? 'all' : [], liked: only === 'liked', albums: only === 'albums' } : null;
if (onePlaylist && !selection.playlists.length) throw new Error(`No owned playlist called "${onePlaylist}"`);
const chosen = selection ? selectPlan(plan, selection) : plan;
const c = chosen.counts;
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

const before = progress.hashes ?? {};
// Playlists are checked one by one in applyPlan. Liked songs and albums start again if they changed, and only
// the parts in this run take the new fingerprint, so a part you left out isn't later mistaken for done.
progress.hashes = { ...before };
for (const k of ['liked', 'albums']) {
  if (!chosen[k].targetIds.length) continue;
  if (before[k] !== hashes[k] && progress[k]) progress[k].batchesDone = 0;
  progress.hashes[k] = hashes[k];
}
delete progress.planHash;
const token = await signIn({ clientId: need('TIDAL_CLIENT_ID'), redirectUri: process.env.TIDAL_REDIRECT_URI || 'http://127.0.0.1:8889/callback' });
if (!plan.checkedLive) await forgetDeletedPlaylists(token); // never add to a playlist that's been deleted
const writer = createTidalWriter({ token, countryCode });
const receipts = await readReceipts();
const receipt = { id: new Date().toISOString(), target: 'tidal', playlists: [], liked: [], albums: [] };
receipts.push(receipt);
const save = async (p) => { await writeFile(PROGRESS, JSON.stringify(p, null, 2)); await writeReceipts(receipts); };
await save(progress);
await applyPlan(chosen, writer, progress, save, { receipt });
receipt.finishedAt = new Date().toISOString();
// A run that added nothing new leaves no receipt, so there's no empty switch to undo.
if (!receipt.playlists.length && !receipt.liked.length && !receipt.albums.length) {
  receipts.splice(receipts.indexOf(receipt), 1);
  console.log('Nothing new was added, so there is nothing to undo for this run.');
}
await writeReceipts(receipts);
console.log('Done. New playlists are unlisted, so only you can find them until you change that in Tidal.');
