// Grades Tidal albums found by text search against a saved Spotify album. Pure, so it's unit tested.
// - likely: same title and a shared artist, once edition words are set aside ("Deluxe", "Remastered")
//   and both sides have the same edition words, or neither has any.
// - needs_review: same base title and a shared artist, but a different edition, e.g. "GUTS (spilled)"
//   against "GUTS". The user decides in the dashboard.
// - missing: nothing with the same base title by the same artist.
import { normaliseArtist } from './matcher.js';

const EDITION = /\b(deluxe|expanded|edition|remaster(ed)?|anniversary|special|bonus|version|explicit|clean|spilled|complete|extended|super|live|mono|stereo)\b/;
const tidy = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

// "GUTS (spilled)" -> { base: "guts", edition: "spilled" }. Only bracketed or dash-separated parts that
// look like edition words are set aside, so "Lemonade" and "Black Holes and Revelations" stay whole.
export function parseAlbumTitle(raw = '') {
  const editions = [];
  let t = raw.replace(/[([]([^)\]]*)[)\]]/g, (m, inner) => (EDITION.test(tidy(inner)) ? (editions.push(tidy(inner)), ' ') : m));
  t = t.replace(/\s[-–]\s(.*)$/, (m, rest) => (EDITION.test(tidy(rest)) ? (editions.push(tidy(rest)), ' ') : m));
  return { base: tidy(t), edition: editions.sort().join(' ') };
}

const shareArtist = (a = [], b = []) => {
  const nb = new Set(b.map(normaliseArtist));
  return a.map(normaliseArtist).some((x) => nb.has(x));
};

export function gradeAlbum(source, candidates) {
  const s = parseAlbumTitle(source.title);
  let best = { grade: 'missing', reason: 'No album with this title by this artist on Tidal', candidate: null };
  for (const c of candidates) {
    if (!shareArtist(source.artists, c.artists)) continue;
    const t = parseAlbumTitle(c.title);
    if (t.base !== s.base) continue;
    if (t.edition === s.edition) return { grade: 'likely', reason: 'Same title and artist', candidate: c };
    if (best.grade === 'missing') best = { grade: 'needs_review', reason: `Different edition: "${c.title}"`, candidate: c };
  }
  return best;
}
