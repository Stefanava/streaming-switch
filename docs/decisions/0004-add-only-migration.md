# 4. Migration to Tidal is add-only, dry run first

- **Date:** 9 Dec 2026
- **Status:** accepted

## Context

Migration writes to someone's Tidal account. Mistakes there are visible and tedious to undo, and a run over hundreds of tracks can stop part way.

## Decision

- `npm run migrate` is a dry run by default: it writes `data/migration-plan.json` and changes nothing. `--apply` does the writes, and `--playlist "Name"` limits a first real run to one playlist.
- The Tidal writer can only send POST: create playlist, add playlist items, add to liked tracks and saved albums. There is no code path for DELETE, PATCH or PUT.
- New playlists are UNLISTED, so nothing becomes public without the user choosing to.
- Exact and likely matches are added, "needs review" only if the user accepted it in the dashboard, missing never.
- Each request carries an idempotency key made from its content, and progress is saved after every request, so retries and resumed runs don't add things twice. Tidal refuses (409) to add a liked song or album that's already there, so those batches fall back to one item at a time and skip what's already in the collection.
- Copied: owned playlists, liked songs (oldest first, to keep the order), saved albums found by the same barcode, or by a title and artist search (a different edition only if the user accepts it in the dashboard). Not copied yet: followed artists (names alone are too ambiguous) and playlists the user follows but doesn't own.

Rejected: syncing (would need deletes), matching artists by name (too ambiguous without a review step).

## Consequences

Running it twice is safe but won't remove anything the user later took out of Spotify. Barcodes alone found 92 of 144 albums (64%), often because Tidal has a different regional edition. The title and artist search brings that to 136 (94%), with 2 left for the user to review.

## Updates

- **9 Dec 2026:** both of those albums were accepted, so 138 of 144 (96%) were copied.
- **9 Dec 2026:** undo was added. Copying is still add-only, but a separate module, `src/tidal-undo.js`, can send DELETE, and removes only what a switch's receipt lists.
- **9 Dec 2026:** idempotency keys also include an id for each run. Tidal keeps keys for an hour, so without it, switching again soon after an undo created nothing.
