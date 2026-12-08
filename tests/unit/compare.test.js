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
