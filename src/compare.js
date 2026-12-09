// Checks each track in the library against a target catalogue and grades the matches.
import { bestMatch, gradeCandidate } from './matcher.js';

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

const RANK = ['exact', 'likely', 'needs_review', 'missing'];

// Spotify sometimes returns ISRCs in lower case (or with hyphens), which Tidal rejects with a 400.
// An ISRC is 12 letters and digits; anything else is treated as missing, so text search is used.
export function normaliseIsrc(isrc) {
  const s = String(isrc ?? '').replace(/[-\s]/g, '').toUpperCase();
  return /^[A-Z]{2}[A-Z0-9]{3}\d{7}$/.test(s) ? s : null;
}

// target: { byIsrc(isrc), search(query) } returning candidate tracks.
// done: results from an earlier, interrupted run, keyed by track key, which are reused instead of re-checked.
// onResult: called after each newly checked track, so the caller can save progress.
export async function compareLibrary(library, target, { onProgress = () => {}, onResult = () => {}, limit = Infinity, done = {} } = {}) {
  const tracks = uniqueTracks(library).slice(0, limit);
  const results = [];
  for (const [i, t] of tracks.entries()) {
    if (done[t.key]) {
      // Saved results are re-graded with the current matcher, so a matcher fix applies without new API calls.
      const prev = { ...done[t.key], in: t.in, durationMs: done[t.key].durationMs ?? t.durationMs };
      if (prev.candidate && prev.grade !== 'exact') Object.assign(prev, gradeCandidate(prev, prev.candidate));
      results.push(prev);
      onProgress(i + 1, tracks.length, true);
      continue;
    }
    let match;
    let error = null;
    if (!t.title?.trim()) {
      const result = { key: t.key, title: '(no title)', artists: t.artists, in: t.in, grade: 'missing', reason: 'No title on Spotify, probably a local file or a removed track', candidate: null };
      results.push(result);
      await onResult(result);
      onProgress(i + 1, tracks.length, false);
      continue;
    }
    try {
      const isrc = normaliseIsrc(t.isrc);
      const candidates = isrc ? await target.byIsrc(isrc) : [];
      match = bestMatch({ ...t, isrc }, candidates);
      if (match.grade !== 'exact') {
        try {
          const fallback = bestMatch({ ...t, isrc: normaliseIsrc(t.isrc) }, await target.search(`${t.title} ${t.artists[0] ?? ''}`.trim()));
          if (RANK.indexOf(fallback.grade) < RANK.indexOf(match.grade)) match = fallback;
        } catch (err) {
          if (match.grade === 'missing') error = err.message;
        }
      }
    } catch (err) {
      match = { grade: 'missing', reason: 'Lookup failed', candidate: null };
      error = err.message;
    }
    const result = { key: t.key, title: t.title, artists: t.artists, album: t.album, durationMs: t.durationMs, in: t.in, isrc: t.isrc, grade: match.grade, reason: error ? `Not checked properly: ${error}` : match.reason, candidate: match.candidate, ...(error ? { error: true } : {}) };
    results.push(result);
    await onResult(result);
    onProgress(i + 1, tracks.length, false);
  }
  const counts = Object.fromEntries(RANK.map((g) => [g, results.filter((r) => r.grade === g).length]));
  return { comparedAt: new Date().toISOString(), target: target.name ?? 'tidal', total: results.length, counts, errors: results.filter((r) => r.error).length, results };
}
