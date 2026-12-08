import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareLibrary, uniqueTracks } from '../../src/compare.js';

const library = {
  liked: [{ title: 'Heroes', artists: ['David Bowie'], durationMs: 371000, isrc: 'X1' }],
  playlists: [{ name: 'Mix', tracks: [
    { title: 'Heroes', artists: ['David Bowie'], durationMs: 371000, isrc: 'X1' },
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
    byIsrc: async (isrc) => (isrc === 'X1' ? [{ title: 'Heroes', artists: ['David Bowie'], isrc: 'X1' }] : []),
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
    byIsrc: async (isrc) => { if (isrc === 'X1') throw new Error('boom'); return []; },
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

test('Tidal search falls back to the second endpoint form when the first is rejected', async () => {
  const seen = [];
  const fetchImpl = async (url) => {
    const u = String(url);
    if (u.includes('oauth2/token')) return new Response(JSON.stringify({ access_token: 't' }));
    seen.push(new URL(u).pathname);
    if (u.includes('/searchResults/') && !u.includes('/relationships/')) return new Response('{"errors":[{"code":"INVALID_RESOURCE_ID"}]}', { status: 400 });
    if (u.includes('/relationships/tracks')) return new Response(JSON.stringify({ data: [{ id: '9', type: 'tracks' }] }));
    return new Response(JSON.stringify({ data: [{ id: '9', type: 'tracks', attributes: { title: 'Velvet Night', duration: 'PT3M' }, relationships: { artists: { data: [] } } }] }));
  };
  const tidal = createTidalClient({ clientId: 'id', clientSecret: 's', fetchImpl });
  const tracks = await tidal.search('Velvet Night Sienna Rose');
  assert.equal(tracks[0].title, 'Velvet Night');
  await tidal.search('Another song');
  assert.equal(seen.filter((p) => p.endsWith('/relationships/tracks')).length, 2, 'remembers the form that worked');
});
