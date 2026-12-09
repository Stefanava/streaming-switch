// Carries out a migration plan with a Tidal writer, saving progress after every request so an
// interrupted run picks up where it stopped. Add-only: it never removes anything.
// The receipt records exactly what this run added (new playlists, and only the liked songs and albums that
// weren't already there), so the run can be undone later without touching anything you had before.
import crypto from 'node:crypto';
import { batches } from './migrate-plan.js';

const hashOf = (ids) => crypto.createHash('sha256').update(ids.join(',')).digest('hex').slice(0, 16);

export async function applyPlan(plan, writer, progress, save, { log = console.log, only = null, receipt = { playlists: [], liked: [], albums: [] } } = {}) {
  progress.playlists ??= {};
  progress.liked ??= { batchesDone: 0 };
  progress.albums ??= { batchesDone: 0 };
  const want = (part) => !only || only === part;

  if (want('playlists')) {
    for (const p of plan.playlists) {
      if (!p.targetIds.length) continue;
      const state = (progress.playlists[p.spotifyId] ??= { batchesDone: 0 });
      const h = hashOf(p.targetIds);
      if (state.hash && state.hash !== h) state.batchesDone = 0; // the playlist changed: add again, duplicates are skipped
      state.hash = h;
      if (!state.tidalId) {
        state.tidalId = await writer.createPlaylist(p.name, 'Copied from Spotify by streaming-switch.');
        receipt.playlists.push({ spotifyId: p.spotifyId, name: p.name, targetId: state.tidalId, tracks: p.targetIds.length });
        await save(progress);
      }
      const parts = batches(p.targetIds);
      for (let i = state.batchesDone; i < parts.length; i++) {
        await writer.addToPlaylist(state.tidalId, parts[i]);
        state.batchesDone = i + 1;
        await save(progress);
      }
      log(`Playlist "${p.name}": ${p.targetIds.length} tracks${p.skipped.length ? `, ${p.skipped.length} skipped` : ''}`);
    }
  }
  for (const [part, add] of [['liked', 'addLikedTracks'], ['albums', 'addAlbums']]) {
    if (!want(part)) continue;
    if (!plan[part].targetIds.length) continue;
    const parts = batches(plan[part].targetIds);
    for (let i = progress[part].batchesDone; i < parts.length; i++) {
      const out = await writer[add](parts[i]);
      receipt[part].push(...(out?.added ?? []));
      progress[part].batchesDone = i + 1;
      await save(progress);
    }
    log(`${part === 'liked' ? 'Liked songs' : 'Saved albums'}: ${plan[part].targetIds.length} added`);
  }
  return progress;
}
