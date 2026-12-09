// Carries out a migration plan with a Tidal writer, saving progress after every request so an
// interrupted run picks up where it stopped. Add-only: it never removes anything.
import { batches } from './migrate-plan.js';

export async function applyPlan(plan, writer, progress, save, { log = console.log, only = null } = {}) {
  progress.playlists ??= {};
  progress.liked ??= { batchesDone: 0 };
  progress.albums ??= { batchesDone: 0 };
  const want = (part) => !only || only === part;

  if (want('playlists')) {
    for (const p of plan.playlists) {
      if (!p.tidalIds.length) continue;
      const state = (progress.playlists[p.spotifyId] ??= { batchesDone: 0 });
      if (!state.tidalId) {
        state.tidalId = await writer.createPlaylist(p.name, 'Copied from Spotify by streaming-switch.');
        await save(progress);
      }
      const parts = batches(p.tidalIds);
      for (let i = state.batchesDone; i < parts.length; i++) {
        await writer.addToPlaylist(state.tidalId, parts[i]);
        state.batchesDone = i + 1;
        await save(progress);
      }
      log(`Playlist "${p.name}": ${p.tidalIds.length} tracks${p.skipped.length ? `, ${p.skipped.length} skipped` : ''}`);
    }
  }
  for (const [part, add] of [['liked', 'addLikedTracks'], ['albums', 'addAlbums']]) {
    if (!want(part)) continue;
    const parts = batches(plan[part].tidalIds);
    for (let i = progress[part].batchesDone; i < parts.length; i++) {
      await writer[add](parts[i]);
      progress[part].batchesDone = i + 1;
      await save(progress);
    }
    log(`${part === 'liked' ? 'Liked songs' : 'Saved albums'}: ${plan[part].tidalIds.length} added`);
  }
  return progress;
}
