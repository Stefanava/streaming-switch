import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareLibrary, uniqueTracks, normaliseIsrc } from '../../src/compare.js';

const library = {
  liked: [{ title: 'Heroes', artists: ['David Bowie'], durationMs: 371000, isrc: 'GBAAA0000001' }],
  playlists: [{ name: 'Mix', tracks: [
    { title: 'Heroes', artists: ['David Bowie'], durationMs: 371000, isrc: 'GBAAA0000001' },
    { title: 'Creep', artists: ['Radiohead'], durationMs: 238000, isrc: null },
  ] }],
};

test('tracks in several places are checked once', () => {
  const u = uniqueTracks(library);
  assert.equal(u.length, 2);
  assert.deepEqual(u[0].in, ['Liked songs', 'Mix']);
});

test('falls back to text search when there is no ISRC match', async () => {
  const target = {
    byIsrc: async (isrc) => (isrc === 'GBAAA0000001' ? [{ title: 'Heroes', artists: ['David Bowie'], isrc: 'GBAAA0000001' }] : []),
    search: async () => [{ title: 'Creep - Live', artists: ['Radiohead'], durationMs: 250000 }],
  };
  const r = await compareLibrary(library, target);
  assert.deepEqual(r.counts, { exact: 1, likely: 0, needs_review: 1, missing: 0 });
});

import { createTidalClient } from '../../src/tidal.js';

test('Tidal JSON:API responses become plain tracks with artist names', async () => {
  const fetchImpl = async (url) => {
    const u = String(url);
    if (u.includes('oauth2/token')) return new Response(JSON.stringify({ access_token: 't', expires_in: 3600 }));
    return new Response(JSON.stringify({
      data: [{ id: '1', type: 'tracks', attributes: { title: 'Creep', version: 'Live', duration: 'PT4M10S', isrc: 'GBAAA1' }, relationships: { artists: { data: [{ id: 'a', type: 'artists' }] } } }],
      included: [{ id: 'a', type: 'artists', attributes: { name: 'Radiohead' } }],
    }));
  };
  const tidal = createTidalClient({ clientId: 'id', clientSecret: 's', fetchImpl });
  assert.deepEqual(await tidal.byIsrc('GBAAA1'), [{ tidalId: '1', title: 'Creep - Live', artists: ['Radiohead'], durationMs: 250000, isrc: 'GBAAA1' }]);
});

test('a failed lookup marks the track and the run carries on', async () => {
  const target = {
    byIsrc: async (isrc) => { if (isrc === 'GBAAA0000001') throw new Error('boom'); return []; },
    search: async () => { throw new Error('search down'); },
  };
  const r = await compareLibrary(library, target);
  assert.equal(r.total, 2);
  assert.equal(r.errors, 2);
  assert.ok(r.results.every((x) => x.grade === 'missing' && x.error));
});

test('tracks already checked in an earlier run are reused, not re-checked', async () => {
  let calls = 0;
  const target = { byIsrc: async () => { calls++; return []; }, search: async () => { calls++; return []; } };
  const first = await compareLibrary(library, target);
  const done = Object.fromEntries(first.results.map((x) => [x.key, x]));
  calls = 0;
  await compareLibrary(library, target, { done });
  assert.equal(calls, 0);
});

test('Tidal search sends the query as filter[query] and reads hits from data[0]', async () => {
  let searchUrl = null;
  const fetchImpl = async (url) => {
    const u = new URL(String(url));
    if (u.href.includes('oauth2/token')) return new Response(JSON.stringify({ access_token: 't' }));
    if (u.pathname.endsWith('/searchResults')) {
      searchUrl = u;
      return new Response(JSON.stringify({ data: [{ id: 'x', type: 'searchResults', relationships: { tracks: { data: [{ id: '9', type: 'tracks' }] } } }] }));
    }
    return new Response(JSON.stringify({ data: [{ id: '9', type: 'tracks', attributes: { title: 'Velvet Night', duration: 'PT3M' }, relationships: { artists: { data: [] } } }] }));
  };
  const tidal = createTidalClient({ clientId: 'id', clientSecret: 's', fetchImpl });
  const tracks = await tidal.search('Velvet Night  Sienna Rose');
  assert.equal(searchUrl.searchParams.get('filter[query]'), 'Velvet Night Sienna Rose');
  assert.equal(tracks[0].title, 'Velvet Night');
});

test('lower-case ISRCs from Spotify are upper-cased before lookup, and invalid ones skipped', async () => {
  assert.equal(normaliseIsrc('ushm81438869'), 'USHM81438869');
  assert.equal(normaliseIsrc('US-HM8-14-38869'), 'USHM81438869');
  assert.equal(normaliseIsrc('nonsense'), null);
  const looked = [];
  const target = {
    byIsrc: async (isrc) => { looked.push(isrc); return [{ title: 'Space', artists: ['Barney Artist'], isrc }]; },
    search: async () => [],
  };
  const r = await compareLibrary({ liked: [{ title: 'Space', artists: ['Barney Artist'], durationMs: 200000, isrc: 'ushm81438869' }], playlists: [] }, target);
  assert.deepEqual(looked, ['USHM81438869']);
  assert.equal(r.counts.exact, 1);
});

test('results saved by an earlier run are re-graded with the current matcher', async () => {
  const t = { title: 'Medicine - Original Mix', artists: ['X'], durationMs: 300000, isrc: null };
  const key = 'Medicine - Original Mix|X';
  const done = { [key]: { key, title: t.title, artists: t.artists, grade: 'needs_review', reason: 'old', candidate: { title: 'Medicine', artists: ['X'], durationMs: 300000 } } };
  const target = { byIsrc: async () => [], search: async () => { throw new Error('should not call the API'); } };
  const r = await compareLibrary({ liked: [t], playlists: [] }, target, { done });
  assert.equal(r.results[0].grade, 'likely');
});
