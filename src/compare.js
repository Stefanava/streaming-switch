// Checks each track in the library against a target catalogue and grades the matches.
import { bestMatch } from './matcher.js';

export function uniqueTracks(library) {
  const seen = new Map();
  const add = (t, where) => {
    const key = t.isrc || `${t.title}|${t.artists.join(',')}`;
    if (!seen.has(key)) seen.set(key, { ...t, key, in: [] });
    seen.get(key).in.push(where);
  };
  library.liked.forEach((t) => add(t, 'Liked songs'));
  library.playlists.forEach((p) => p.tracks.forEach((t) => add(t, p.name)));
  return [...seen.values()];
}

// target: { byIsrc(isrc), search(query) } returning candidate tracks
export async function compareLibrary(library, target, { onProgress = () => {}, limit = Infinity } = {}) {
  const tracks = uniqueTracks(library).slice(0, limit);
  const results = [];
  for (const [i, t] of tracks.entries()) {
    let candidates = t.isrc ? await target.byIsrc(t.isrc) : [];
    let match = bestMatch(t, candidates);
    if (match.grade !== 'exact') {
      candidates = await target.search(`${t.title} ${t.artists[0] ?? ''}`.trim());
      const fallback = bestMatch(t, candidates);
      if (['exact', 'likely', 'needs_review', 'missing'].indexOf(fallback.grade) < ['exact', 'likely', 'needs_review', 'missing'].indexOf(match.grade)) match = fallback;
    }
    results.push({ key: t.key, title: t.title, artists: t.artists, album: t.album, in: t.in, isrc: t.isrc, grade: match.grade, reason: match.reason, candidate: match.candidate });
    onProgress(i + 1, tracks.length);
  }
  const counts = Object.fromEntries(['exact', 'likely', 'needs_review', 'missing'].map((g) => [g, results.filter((r) => r.grade === g).length]));
  return { comparedAt: new Date().toISOString(), target: target.name ?? 'tidal', total: results.length, counts, results };
}
