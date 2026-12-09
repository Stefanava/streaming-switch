import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPlan, batches, decide } from '../../src/migrate-plan.js';
import { applyPlan } from '../../src/migrate-apply.js';
import { createTidalWriter, idempotencyKey } from '../../src/tidal-user.js';

const t = (isrc, title = isrc) => ({ title, artists: ['A'], isrc });
const r = (key, grade, tidalId) => ({ key, grade, reason: grade, candidate: tidalId ? { tidalId } : null });
const library = {
  liked: [t('NEW'), t('OLD')],
  playlists: [
    { spotifyId: 'p1', name: 'Mine', owned: true, tracks: [t('E'), t('L'), t('R'), t('M')] },
    { spotifyId: 'p2', name: 'Followed', owned: false, tracks: [] },
  ],
  albums: [{ spotifyId: 'a1', title: 'Found', artists: ['A'], upc: '1' }, { spotifyId: 'a2', title: 'Lost', artists: ['A'], upc: '2' }],
  artists: [{ name: 'A' }],
};
const results = { results: [r('NEW', 'exact', 'tN'), r('OLD', 'likely', 'tO'), r('E', 'exact', 'tE'), r('L', 'likely', 'tL'), r('R', 'needs_review', 'tR'), r('M', 'missing')] };

test('only exact, likely and accepted matches are added', () => {
  assert.equal(decide(results.results[4]).add, false);
  assert.equal(decide(results.results[4], { R: 'accept' }).add, true);
  assert.equal(decide(results.results[4], { R: 'reject' }).reason, 'you said not the same');
  assert.equal(decide(results.results[5]).add, false);
  const plan = buildPlan(library, results, { R: 'accept' }, { a1: 'tA1' });
  assert.deepEqual(plan.playlists[0].targetIds, ['tE', 'tL', 'tR']);
  assert.equal(plan.playlists[0].skipped[0].title, 'M');
});

test('copies owned playlists only, liked songs oldest first, and albums found by barcode', () => {
  const plan = buildPlan(library, results, {}, { a1: 'tA1' });
  assert.deepEqual(plan.playlists.map((p) => p.name), ['Mine']);
  assert.deepEqual(plan.notCopied.playlists, ['Followed']);
  assert.deepEqual(plan.liked.targetIds, ['tO', 'tN']);
  assert.deepEqual(plan.albums.targetIds, ['tA1']);
  assert.equal(plan.albums.skipped[0].title, 'Lost');
});

test('batches hold at most 50', () => {
  assert.deepEqual(batches(Array.from({ length: 120 }, (_, i) => i)).map((b) => b.length), [50, 50, 20]);
});

function fakeWriter({ failOnCall = Infinity } = {}) {
  const calls = [];
  const step = (name, ...a) => { if (calls.length + 1 === failOnCall) throw new Error('network'); calls.push([name, ...a]); };
  return {
    calls,
    createPlaylist: async (name) => { step('create', name); return `tidal-${name}`; },
    addToPlaylist: async (id, ids) => step('playlist', id, ids.length),
    addLikedTracks: async (ids) => step('liked', ids.length),
    addAlbums: async (ids) => step('albums', ids.length),
  };
}

test('an interrupted run resumes without creating the playlist again or repeating batches', async () => {
  const big = { ...buildPlan(library, results, {}, {}), playlists: [{ spotifyId: 'p1', name: 'Mine', targetIds: Array.from({ length: 120 }, (_, i) => `t${i}`), skipped: [] }] };
  const progress = {};
  const save = async () => {};
  const first = fakeWriter({ failOnCall: 3 });
  await assert.rejects(applyPlan(big, first, progress, save, { log: () => {} }));
  assert.deepEqual(first.calls, [['create', 'Mine'], ['playlist', 'tidal-Mine', 50]]);
  const second = fakeWriter();
  await applyPlan(big, second, progress, save, { log: () => {} });
  assert.deepEqual(second.calls.slice(0, 2), [['playlist', 'tidal-Mine', 50], ['playlist', 'tidal-Mine', 20]]);
  assert.ok(!second.calls.some(([n]) => n === 'create'));
});

test('the writer only ever POSTs, makes playlists unlisted, and retries a rate limit with the same key', async () => {
  const sent = [];
  let first = true;
  const fetchImpl = async (url, opts) => {
    sent.push({ url, ...opts });
    if (first && url.includes('/relationships/items')) { first = false; return { ok: false, status: 429, headers: { get: () => '0' } }; }
    return { ok: true, status: 201, json: async () => ({ data: { id: 'pl1' } }) };
  };
  const w = createTidalWriter({ token: 'x', fetchImpl, sleep: async () => {} });
  assert.equal(await w.createPlaylist('Mine', 'desc'), 'pl1');
  await w.addToPlaylist('pl1', ['t1', 't2']);
  await w.addLikedTracks(['t1']);
  assert.ok(sent.every((s) => s.method === 'POST'));
  assert.equal(JSON.parse(sent[0].body).data.attributes.accessType, 'UNLISTED');
  assert.equal(sent[1].headers['Idempotency-Key'], sent[2].headers['Idempotency-Key']);
  assert.equal(JSON.parse(sent[2].body).meta.onDuplicates, 'SKIP');
  assert.match(sent[3].url, /\/userCollectionTracks\/me\/relationships\/items/);
});

test('different requests get different idempotency keys', () => {
  assert.notEqual(idempotencyKey('/a', { data: [1] }), idempotencyKey('/a', { data: [2] }));
});

test('the same request in a later run gets a new key, so it is really sent again (for example after an undo)', async () => {
  const keys = [];
  const fetchImpl = async (url, opts) => { keys.push(opts.headers['Idempotency-Key']); return { ok: true, status: 201, json: async () => ({ data: { id: 'pl' } }) }; };
  await createTidalWriter({ token: 'x', fetchImpl }).createPlaylist('Mine', 'd');
  await createTidalWriter({ token: 'x', fetchImpl }).createPlaylist('Mine', 'd');
  assert.notEqual(keys[0], keys[1]);
});

test('a liked song matching the same Tidal track as another is added once', () => {
  const lib = { ...library, liked: [t('X1', 'Song'), t('X2', 'Song (2011 mix)')] };
  const res = { results: [...results.results, r('X1', 'exact', 'same'), r('X2', 'likely', 'same')] };
  const plan = buildPlan(lib, res, {}, {});
  assert.deepEqual(plan.liked.targetIds, ['same']);
  assert.equal(plan.liked.skipped[0].reason, 'same Tidal track as another liked song');
});

test('when Tidal refuses a batch because some items are already there, the rest are still added', async () => {
  const inCollection = new Set(['t2']);
  const added = [];
  const fetchImpl = async (url, opts) => {
    const ids = JSON.parse(opts.body).data.map((d) => d.id);
    if (ids.some((id) => inCollection.has(id))) return { ok: false, status: 409, text: async () => 'DUPLICATE_ITEMS_IN_COLLECTION' };
    added.push(...ids);
    return { ok: true, status: 204 };
  };
  const w = createTidalWriter({ token: 'x', fetchImpl, sleep: async () => {} });
  const out = await w.addLikedTracks(['t1', 't2', 't3']);
  assert.deepEqual(added, ['t1', 't3']);
  assert.equal(out.alreadyThere, 1);
});

test('albums found by search: same edition added, a different edition only if accepted', () => {
  const lib = { ...library, albums: [{ spotifyId: 's1', title: 'SOUR', artists: ['A'] }, { spotifyId: 's2', title: 'GUTS (spilled)', artists: ['A'] }] };
  const search = { s1: { grade: 'likely', candidate: { tidalId: 'tS' } }, s2: { grade: 'needs_review', candidate: { tidalId: 'tG' } } };
  assert.deepEqual(buildPlan(lib, results, {}, {}, search).albums.targetIds, ['tS']);
  assert.deepEqual(buildPlan(lib, results, { 'album:s2': 'accept' }, {}, search).albums.targetIds, ['tS', 'tG']);
});

test('checking which copied playlists still exist only reads, and treats 404 as deleted', async () => {
  const { existingPlaylists } = await import('../../src/tidal-user.js');
  const sent = [];
  let limited = true;
  const fetchImpl = async (url, opts) => {
    sent.push(opts?.method ?? 'GET');
    if (url.includes('/slow') && limited) { limited = false; return { ok: false, status: 429, headers: { get: () => '0' } }; }
    return url.includes('/gone') ? { ok: false, status: 404 } : { ok: true, status: 200 };
  };
  const found = await existingPlaylists('x', ['here', 'gone', 'slow'], { fetchImpl, sleep: async () => {} });
  assert.deepEqual([...found], ['here', 'slow']);
  assert.ok(sent.every((m) => m === 'GET'));
});
