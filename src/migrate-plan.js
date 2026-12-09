// Works out what migration would add to Tidal, from the library, the comparison results and the
// user's review decisions. Pure, so it's unit tested and the dry run needs no sign-in.
//
// Rules:
// - exact and likely matches are added; "needs review" only if the user accepted it; missing never.
// - only playlists the user owns are copied (others can't be read, and aren't theirs to copy).
// - liked songs are added oldest first, so Tidal's "date added" order matches Spotify's.
// - saved albums are added when Tidal has the same barcode (UPC), or a text search finds the same title
//   and artist; a different edition is added only if the user accepted it.
// - followed artists aren't copied yet: names alone are too ambiguous to match safely.
import { uniqueTracks } from './compare.js';

const keyOf = (t) => uniqueTracks({ liked: [t], playlists: [] })[0].key;

export function decide(result, decisions = {}) {
  if (!result) return { add: false, reason: 'not compared' };
  if (result.grade === 'exact' || result.grade === 'likely') return { add: true };
  if (result.grade === 'needs_review') {
    if (decisions[result.key] === 'accept') return { add: true };
    return { add: false, reason: decisions[result.key] === 'reject' ? 'you said not the same' : 'needs review, not decided' };
  }
  return { add: false, reason: result.reason || 'not on Tidal' };
}

// unique: different Spotify tracks can match the same Tidal track. Tidal refuses (409) to add one twice
// to a collection, so liked songs keep only the first. Playlists keep repeats, as Spotify did.
function tracksFor(list, byKey, decisions, { unique = false } = {}) {
  const targetIds = [], skipped = [], seen = new Set();
  for (const t of list) {
    const r = byKey.get(keyOf(t));
    const d = decide(r, decisions);
    if (d.add && r.candidate?.tidalId && unique && seen.has(r.candidate.tidalId)) skipped.push({ title: t.title, artists: t.artists, reason: 'same Tidal track as another liked song' });
    else if (d.add && r.candidate?.tidalId) { targetIds.push(r.candidate.tidalId); seen.add(r.candidate.tidalId); }
    else skipped.push({ title: t.title, artists: t.artists, reason: d.reason || 'no Tidal id' });
  }
  return { targetIds, skipped };
}

export function buildPlan(library, results, decisions = {}, albumMatches = {}, albumSearch = {}) {
  const byKey = new Map(results.results.map((r) => [r.key, r]));
  const playlists = library.playlists
    .filter((p) => p.owned && p.tracks.length)
    .map((p) => ({ spotifyId: p.spotifyId, name: p.name, ...tracksFor(p.tracks, byKey, decisions) }));
  const liked = tracksFor([...library.liked].reverse(), byKey, decisions, { unique: true });
  const albums = { targetIds: [], skipped: [] };
  for (const a of library.albums ?? []) {
    const found = albumSearch[a.spotifyId];
    const accepted = found?.grade === 'likely' || (found?.grade === 'needs_review' && decisions[`album:${a.spotifyId}`] === 'accept');
    const id = albumMatches[a.spotifyId] || (accepted ? found.candidate.tidalId : null);
    if (id && albums.targetIds.includes(id)) albums.skipped.push({ title: a.title, artists: a.artists, reason: 'same Tidal album as another saved album' });
    else if (id) albums.targetIds.push(id);
    else albums.skipped.push({ title: a.title, artists: a.artists, reason: found?.grade === 'needs_review' ? (decisions[`album:${a.spotifyId}`] === 'reject' ? 'you said not the same' : 'needs review, not decided') : found ? found.reason : 'no Tidal album with the same barcode' });
  }
  const notCopied = {
    playlists: library.playlists.filter((p) => !p.owned).map((p) => p.name),
    artists: (library.artists ?? []).length,
  };
  return { createdAt: new Date().toISOString(), counts: countsOf(playlists, liked, albums), playlists, liked, albums, notCopied };
}

const countsOf = (playlists, liked, albums) => ({
    playlists: playlists.length,
    playlistTracks: playlists.reduce((n, p) => n + p.targetIds.length, 0),
    playlistTracksSkipped: playlists.reduce((n, p) => n + p.skipped.length, 0),
    liked: liked.targetIds.length,
    likedSkipped: liked.skipped.length,
    albums: albums.targetIds.length,
    albumsSkipped: albums.skipped.length,
});

// Keeps only what the person chose to copy: { playlists: 'all' | [spotifyId], liked: bool, albums: bool }.
export function selectPlan(plan, selection) {
  const none = { targetIds: [], skipped: [] };
  const playlists = selection.playlists === 'all' ? plan.playlists : plan.playlists.filter((p) => (selection.playlists ?? []).includes(p.spotifyId));
  const liked = selection.liked ? plan.liked : none;
  const albums = selection.albums ? plan.albums : none;
  return { ...plan, playlists, liked, albums, counts: countsOf(playlists, liked, albums) };
}

// Splits ids into the batches Tidal accepts (at most 50 per request).
export function batches(ids, size = 50) {
  const out = [];
  for (let i = 0; i < ids.length; i += size) out.push(ids.slice(i, i + size));
  return out;
}
