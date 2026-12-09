// Receipts: what each Switch run added to the platform you switched to, so it can be undone without touching
// anything you had before. data/switch-receipts.json is a list of { id, target, playlists: [{ name, targetId, tracks }],
// liked: [ids], albums: [ids], finishedAt?, undo?: { playlistsDone: [targetId], liked: n, albums: n, finishedAt? } }.
// Ids are the target platform's own; target says which platform (only 'tidal' so far).
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';

export const RECEIPTS = process.env.RECEIPTS_FILE || 'data/switch-receipts.json';

// Runs from before receipts existed only recorded which playlists they created. Those can be undone safely;
// their liked songs and albums can't, because nothing recorded which of them were new.
export function legacyReceipt(progress, plan) {
  const names = new Map((plan?.playlists ?? []).map((p) => [p.spotifyId, p.name]));
  const playlists = Object.entries(progress?.playlists ?? {}).filter(([, s]) => s.tidalId)
    .map(([id, s]) => ({ spotifyId: id, name: names.get(id) ?? 'Copied playlist', targetId: s.tidalId, tracks: null }));
  if (!playlists.length) return null;
  return { id: 'before-receipts', target: 'tidal', legacy: true, playlists, liked: [], albums: [], finishedAt: null };
}

export async function readReceipts(file = RECEIPTS) {
  if (existsSync(file)) return JSON.parse(await readFile(file, 'utf8'));
  const read = async (f) => (existsSync(f) ? JSON.parse(await readFile(f, 'utf8')) : null);
  const legacy = legacyReceipt(await read('data/migration-progress.json'), await read('data/migration-plan.json'));
  return legacy ? [legacy] : [];
}

export async function writeReceipts(receipts, file = RECEIPTS) {
  await mkdir(file.split('/').slice(0, -1).join('/') || '.', { recursive: true });
  await writeFile(file, JSON.stringify(receipts, null, 2));
}

// What undoing a receipt would remove, for the preview.
export const undoSummary = (r) => ({
  id: r.id, target: r.target ?? 'tidal', legacy: !!r.legacy, finishedAt: r.finishedAt ?? null, undone: !!r.undo?.finishedAt,
  playlists: r.playlists.map((p) => ({ name: p.name, tracks: p.tracks, spotifyId: p.spotifyId })), liked: r.liked.length, albums: r.albums.length,
});
