// Grades how well a track on the target platform matches one from the source library.
// Pure functions, no network, so they can be unit tested and evaluated.

export const GRADES = ['exact', 'likely', 'needs_review', 'missing'];

const VERSION_WORDS = [
  'live', 'remix', 'mix', 'remaster', 'remastered', 'acoustic', 'demo', 'edit',
  'radio edit', 'extended', 'instrumental', 'karaoke', 'mono', 'stereo', 'version',
  'unplugged', 'session', 'rerecorded', "taylor's version", 'cover', 'reprise', 'dub',
];

const stripAccents = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');

// Pulls version tags out of "Song - Live at X" or "Song (2011 Remaster)" and returns the bare title.
export function parseTitle(raw = '') {
  let title = stripAccents(raw.toLowerCase());
  const tags = new Set();
  const take = (chunk) => {
    const c = chunk.toLowerCase().trim();
    if (/\bfeat\.?\b|\bft\.?\b|\bwith\b/.test(c)) return true;
    // "Original Mix" and "Original Version" mean the standard track, common in dance music.
    if (/^original( mix| version)?$/.test(c)) return true;
    let found = false;
    for (const w of VERSION_WORDS) {
      if (new RegExp(`\\b${w.replace(/'/g, "'")}\\b`).test(c)) { tags.add(normaliseTag(w)); found = true; }
    }
    return found;
  };
  title = title.replace(/[([]([^)\]]*)[)\]]/g, (m, inner) => (take(inner) ? ' ' : m));
  title = title.replace(/\s[-–]\s(.*)$/, (m, rest) => (take(rest) ? ' ' : m));
  title = title.replace(/&/g, 'and').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  return { title, tags: [...tags].sort() };
}

function normaliseTag(w) {
  if (w === 'remastered') return 'remaster';
  if (w === 'radio edit') return 'edit';
  if (w === 'mix') return 'remix';
  return w;
}

// Remasters and mono/stereo are the same recording for most listeners.
const SAME_RECORDING = new Set(['remaster', 'mono', 'stereo']);
const meaningfulTags = (tags) => tags.filter((t) => !SAME_RECORDING.has(t));

export function normaliseArtist(name = '') {
  return stripAccents(name.toLowerCase()).replace(/^the /, '').replace(/&/g, 'and').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
}

const artistsOverlap = (a = [], b = []) => {
  const nb = new Set(b.map(normaliseArtist));
  return a.map(normaliseArtist).some((x) => nb.has(x));
};

// source/candidate: { title, artists: [string], durationMs, isrc }
export function gradeCandidate(source, candidate, { durationToleranceMs = 5000 } = {}) {
  if (source.isrc && candidate.isrc && source.isrc.toUpperCase() === candidate.isrc.toUpperCase()) {
    return { grade: 'exact', reason: 'Same ISRC' };
  }
  const s = parseTitle(source.title);
  const c = parseTitle(candidate.title);
  if (s.title !== c.title) return { grade: 'missing', reason: 'Different title' };
  if (!artistsOverlap(source.artists, candidate.artists)) return { grade: 'missing', reason: 'Different artist' };

  const sTags = meaningfulTags(s.tags).join(',');
  const cTags = meaningfulTags(c.tags).join(',');
  if (sTags !== cTags) {
    return { grade: 'needs_review', reason: `Different version (${sTags || 'original'} vs ${cTags || 'original'})` };
  }
  const diff = Math.abs((source.durationMs ?? 0) - (candidate.durationMs ?? 0));
  if (source.durationMs && candidate.durationMs && diff > durationToleranceMs) {
    return { grade: 'needs_review', reason: `Length differs by ${Math.round(diff / 1000)}s` };
  }
  return { grade: 'likely', reason: 'Same title, artist and length' };
}

// Picks the best grade across all candidates found for a source track.
export function bestMatch(source, candidates = []) {
  let best = { grade: 'missing', reason: candidates.length ? 'No candidate matched' : 'Not found', candidate: null };
  for (const candidate of candidates) {
    const r = gradeCandidate(source, candidate);
    if (GRADES.indexOf(r.grade) < GRADES.indexOf(best.grade)) best = { ...r, candidate };
    if (best.grade === 'exact') break;
  }
  return best;
}

// ISO 8601 duration (PT3M45S) to milliseconds, for Tidal.
export function isoDurationToMs(iso = '') {
  const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/.exec(iso);
  if (!m) return null;
  return Math.round(((+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0)) * 1000);
}
