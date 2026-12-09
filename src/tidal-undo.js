// Removes from Tidal only what a receipt says Streaming Switch added. Kept apart from tidal-user.js, which can
// only add, so the Switch path has no way to remove anything.
import crypto from 'node:crypto';
import { idempotencyKey } from './tidal-user.js';
import { batches } from './migrate-plan.js';

const API = 'https://openapi.tidal.com/v2';

export function createTidalRemover({ token, runId = crypto.randomUUID(), fetchImpl = fetch, timeoutMs = 20000, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  async function del(path, body) {
    const headers = { Authorization: `Bearer ${token}`, Accept: 'application/vnd.api+json', 'Idempotency-Key': idempotencyKey(`DELETE ${path}`, body ?? null, runId) };
    if (body) headers['Content-Type'] = 'application/vnd.api+json';
    for (let attempt = 0; attempt < 5; attempt++) {
      let res;
      try {
        res = await fetchImpl(`${API}${path}`, { method: 'DELETE', headers, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(timeoutMs) });
      } catch {
        await sleep(2 ** attempt * 1000);
        continue;
      }
      if (res.status === 429 || res.status >= 500) { await sleep((+res.headers?.get?.('retry-after') || 2 ** attempt) * 1000); continue; }
      if (res.status === 404) return { gone: true }; // already removed, for example by hand in Tidal
      if (!res.ok) throw new Error(`Tidal DELETE ${path}: ${res.status} ${(await res.text()).slice(0, 300)}`);
      return {};
    }
    throw new Error(`Tidal DELETE ${path}: gave up after 5 attempts`);
  }
  const items = (type, ids) => ({ data: ids.map((id) => ({ type, id })) });
  return {
    deletePlaylist: (id) => del(`/playlists/${id}`),
    removeLikedTracks: (ids) => del('/userCollectionTracks/me/relationships/items', items('tracks', ids)),
    removeAlbums: (ids) => del('/userCollectionAlbums/me/relationships/items', items('albums', ids)),
  };
}

// After an undo, the migration's saved progress must forget what was removed. Otherwise the preview would still
// call it "already moved", and a later switch would try to add to a playlist that no longer exists. Playlists the
// undo deleted are dropped, so the next switch creates them again; liked songs and albums start again from the
// first batch (anything still there is skipped, so nothing is added twice).
export function forgetUndone(progress, receipt) {
  const gone = new Set(receipt.undo?.playlistsDone ?? []);
  for (const [id, s] of Object.entries(progress.playlists ?? {})) if (gone.has(s.tidalId)) delete progress.playlists[id];
  for (const k of ['liked', 'albums']) {
    if (!receipt[k]?.length || !progress[k]) continue;
    progress[k].batchesDone = 0;
    if (progress.hashes) delete progress.hashes[k];
  }
  return progress;
}

// Undoes one receipt, saving after every request so an interrupted undo picks up where it stopped.
export async function undoReceipt(receipt, remover, save, { log = console.log } = {}) {
  const u = (receipt.undo ??= { playlistsDone: [], liked: 0, albums: 0 });
  for (const p of receipt.playlists) {
    if (u.playlistsDone.includes(p.targetId)) continue;
    await remover.deletePlaylist(p.targetId);
    u.playlistsDone.push(p.targetId);
    await save();
    log(`Deleted playlist "${p.name}"`);
  }
  for (const [part, remove] of [['liked', 'removeLikedTracks'], ['albums', 'removeAlbums']]) {
    const parts = batches(receipt[part]);
    for (let i = Math.ceil(u[part] / 50); i < parts.length; i++) {
      await remover[remove](parts[i]);
      u[part] += parts[i].length;
      await save();
    }
    if (receipt[part].length) log(`${part === 'liked' ? 'Liked songs' : 'Saved albums'}: ${receipt[part].length} removed`);
  }
  u.finishedAt = new Date().toISOString();
  await save();
}
