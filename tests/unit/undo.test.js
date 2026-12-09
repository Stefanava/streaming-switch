// Receipts and undo: a switch records exactly what it added, and undo removes only that.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyPlan } from '../../src/migrate-apply.js';
import { selectPlan } from '../../src/migrate-plan.js';
import { createTidalWriter } from '../../src/tidal-user.js';
import { createTidalRemover, undoReceipt } from '../../src/tidal-undo.js';
import { legacyReceipt, undoSummary } from '../../src/receipts.js';

const plan = {
  playlists: [{ spotifyId: 'p1', name: 'Mine', targetIds: ['t1', 't2'], skipped: [] }, { spotifyId: 'p2', name: 'Other', targetIds: ['t3'], skipped: [{ title: 'x' }] }],
  liked: { targetIds: ['l1', 'l2', 'l3'], skipped: [] },
  albums: { targetIds: ['a1'], skipped: [] },
  notCopied: { playlists: [], artists: 0 },
};

test('choosing what to copy keeps only those parts, and recounts', () => {
  const one = selectPlan(plan, { playlists: ['p2'], liked: false, albums: false });
  assert.deepEqual(one.playlists.map((p) => p.name), ['Other']);
  assert.deepEqual(one.liked.targetIds, []);
  assert.deepEqual(one.counts, { playlists: 1, playlistTracks: 1, playlistTracksSkipped: 1, liked: 0, likedSkipped: 0, albums: 0, albumsSkipped: 0 });
  assert.equal(selectPlan(plan, { playlists: 'all', liked: true, albums: true }).playlists.length, 2);
});

test('the receipt holds new playlists, and only liked songs and albums that were not already there', async () => {
  const inCollection = new Set(['l2']);
  const fetchImpl = async (url, opts) => {
    const body = JSON.parse(opts.body);
    if (url.includes('/playlists?')) return { ok: true, status: 201, json: async () => ({ data: { id: 'new-pl' } }) };
    const ids = body.data.map((d) => d.id);
    if (url.includes('userCollection') && ids.some((id) => inCollection.has(id))) return { ok: false, status: 409, text: async () => 'DUPLICATE' };
    return { ok: true, status: 204 };
  };
  const writer = createTidalWriter({ token: 'x', fetchImpl, sleep: async () => {} });
  const receipt = { playlists: [], liked: [], albums: [] };
  await applyPlan(selectPlan(plan, { playlists: ['p1'], liked: true, albums: true }), writer, {}, async () => {}, { log: () => {}, receipt });
  assert.deepEqual(receipt.playlists.map((p) => [p.name, p.targetId, p.tracks]), [['Mine', 'new-pl', 2]]);
  assert.deepEqual(receipt.liked, ['l1', 'l3']);
  assert.deepEqual(receipt.albums, ['a1']);
});

test('undo removes only what the receipt lists, and an interrupted undo resumes', async () => {
  const receipt = { id: 'r1', playlists: [{ name: 'Mine', targetId: 'pl1' }], liked: Array.from({ length: 60 }, (_, i) => `l${i}`), albums: ['a1'] };
  const calls = [];
  let fail = 2;
  const remover = {
    deletePlaylist: async (id) => { calls.push(['playlist', id]); },
    removeLikedTracks: async (ids) => { if (!--fail) throw new Error('network'); calls.push(['liked', ids.length]); },
    removeAlbums: async (ids) => { calls.push(['albums', ids]); },
  };
  await assert.rejects(undoReceipt(receipt, remover, async () => {}, { log: () => {} }));
  await undoReceipt(receipt, remover, async () => {}, { log: () => {} });
  assert.deepEqual(calls, [['playlist', 'pl1'], ['liked', 50], ['liked', 10], ['albums', ['a1']]]);
  assert.ok(receipt.undo.finishedAt);
  assert.equal(undoSummary(receipt).undone, true);
});

test('the remover sends DELETE with the items Tidal expects, and treats a playlist already gone as done', async () => {
  const sent = [];
  const fetchImpl = async (url, opts) => { sent.push({ url, ...opts }); return url.endsWith('/playlists/gone') ? { ok: false, status: 404 } : { ok: true, status: 200 }; };
  const r = createTidalRemover({ token: 'x', fetchImpl, sleep: async () => {} });
  assert.deepEqual(await r.deletePlaylist('gone'), { gone: true });
  await r.removeLikedTracks(['t1']);
  assert.ok(sent.every((s) => s.method === 'DELETE'));
  assert.equal(sent[1].url, 'https://openapi.tidal.com/v2/userCollectionTracks/me/relationships/items');
  assert.deepEqual(JSON.parse(sent[1].body), { data: [{ type: 'tracks', id: 't1' }] });
});

test('switches from before receipts can undo only the playlists they created', () => {
  const r = legacyReceipt({ playlists: { p1: { tidalId: 'pl1', batchesDone: 1 }, p2: { batchesDone: 0 } } }, { playlists: [{ spotifyId: 'p1', name: 'Mine' }] });
  assert.deepEqual(r.playlists.map((p) => [p.name, p.targetId]), [['Mine', 'pl1']]);
  assert.deepEqual([r.liked, r.albums, r.legacy], [[], [], true]);
  assert.equal(legacyReceipt({}, null), null);
});

test('parts an earlier switch finished are marked, unless they changed since', async () => {
  const { markMoved, hashIds } = await import('../../src/migrate-plan.js');
  const p = () => ({ playlists: [{ spotifyId: 'p1', targetIds: ['t1'] }, { spotifyId: 'p2', targetIds: ['t2'] }, { spotifyId: 'p3', targetIds: ['t3'] }], liked: { targetIds: ['l1'] }, albums: { targetIds: [] } });
  const progress = {
    playlists: { p1: { tidalId: 'x', batchesDone: 1, hash: hashIds(['t1']) }, p2: { tidalId: 'y', batchesDone: 1, hash: hashIds(['old']) } },
    liked: { batchesDone: 1 },
  };
  const out = markMoved(p(), progress, { likedSame: true });
  assert.deepEqual(out.playlists.map((x) => x.alreadyMoved), [true, false, false]); // p2 changed, p3 never sent
  assert.equal(out.liked.alreadyMoved, true);
  assert.equal(out.albums.alreadyMoved, false); // nothing to add isn't "moved"
  assert.equal(markMoved(p(), progress, { likedSame: false }).liked.alreadyMoved, false);
});

test('after an undo, what it removed counts as not moved, so it can be switched again', async () => {
  const { markMoved, hashIds } = await import('../../src/migrate-plan.js');
  const { forgetUndone } = await import('../../src/tidal-undo.js');
  const progress = {
    playlists: { p1: { tidalId: 'pl1', batchesDone: 1, hash: hashIds(['t1']) }, p2: { tidalId: 'pl2', batchesDone: 1, hash: hashIds(['t2']) } },
    liked: { batchesDone: 1 }, hashes: { liked: 'h' },
  };
  const receipt = { playlists: [{ targetId: 'pl1' }], liked: ['l1'], albums: [], undo: { playlistsDone: ['pl1'], liked: 1, albums: 0 } };
  forgetUndone(progress, receipt);
  const plan = markMoved({ playlists: [{ spotifyId: 'p1', targetIds: ['t1'] }, { spotifyId: 'p2', targetIds: ['t2'] }], liked: { targetIds: ['l1'] }, albums: { targetIds: [] } }, progress, { likedSame: progress.hashes.liked === 'h' });
  assert.deepEqual(plan.playlists.map((p) => p.alreadyMoved), [false, true]); // p1 was undone, p2 wasn't touched
  assert.equal(plan.liked.alreadyMoved, false);
  assert.equal(progress.playlists.p1, undefined); // the next switch creates it again rather than adding to a deleted one
});
