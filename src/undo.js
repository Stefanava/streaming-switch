// Undoes a Switch run, removing only what its receipt says was added. Anything you had before stays.
//
// npm run undo                             lists the runs that can be undone
// npm run undo -- --receipt ID             shows what undoing that run would remove (changes nothing)
// npm run undo -- --receipt ID --apply     removes it (asks you to sign in to Tidal)
import { loadEnv, need } from './env.js';
import { readReceipts, writeReceipts, undoSummary } from './receipts.js';
import { signIn } from './tidal-user.js';
import { createTidalRemover, undoReceipt } from './tidal-undo.js';

loadEnv();
const arg = (name) => { const i = process.argv.indexOf(name); return i > -1 ? process.argv[i + 1] : null; };
const receipts = await readReceipts();
const id = arg('--receipt');
if (!id) {
  for (const r of receipts.map(undoSummary)) console.log(`${r.id}${r.undone ? ' (undone)' : ''}: ${r.playlists.length} playlists, ${r.liked} liked songs, ${r.albums} albums`);
  if (!receipts.length) console.log('Nothing to undo yet.');
  process.exit(0);
}
const receipt = receipts.find((r) => r.id === id);
if (!receipt) throw new Error(`No run called ${id}. Run npm run undo to list them.`);
if (receipt.undo?.finishedAt) { console.log('Already undone.'); process.exit(0); }
const s = undoSummary(receipt);
console.log(`Undoing ${id} would remove: ${s.playlists.length} playlists (${s.playlists.map((p) => p.name).join(', ') || 'none'}), ${s.liked} liked songs, ${s.albums} albums.`);
if (!process.argv.includes('--apply')) { console.log('Dry run: nothing was changed. Add --apply to remove them.'); process.exit(0); }
const token = await signIn({ clientId: need('TIDAL_CLIENT_ID'), redirectUri: process.env.TIDAL_REDIRECT_URI || 'http://127.0.0.1:8889/callback' });
await undoReceipt(receipt, createTidalRemover({ token }), () => writeReceipts(receipts));
console.log('Undone.');
