# Next steps and known limitations

## Summary

First real run (9 Dec 2026), Stefan's library against Tidal: 1,394 unique tracks, 1,331 exact, 28 likely, 7 need review, 28 missing. Migration to Tidal is built and dry-run on the real library, but hasn't written to a real account yet. The next step is one real playlist with `--playlist`, then the rest.

## Known limitations

- Spotify only lets personal apps read playlists you own or collaborate on, so followed playlists (including Spotify's own) are listed but not checked.
- 15 of the 21 eval cases were written alongside the matcher. 6 come from the first real run, including two matcher mistakes it caught ("Original Mix" treated as a remix, and a 4-second length difference).
- Tidal changed its search API in mid-2026; the code uses the current `filter[query]` form. 3 tracks hit a Tidal 400 error on `/tracks` that isn't understood yet.
- Only Spotify and Tidal have price and audio quality facts (checked 9 Dec 2026). The other 6 platforms show "not researched". Tidal's price comes from What Hi-Fi, because Tidal's own pricing page blocks automated checks.
- Spotify always shows 100% "your music available", because it's the source. That's correct (staying keeps everything) but it means coverage always favours staying.
- The ranking leaves out any factor without a fixed scale until at least 3 platforms have a value, so for now it scores only coverage and friends.

- Migration hasn't run against a real Tidal account. The sign-in and write calls follow Tidal's API spec (version 2026.12.08) and are tested against a fake, not the real service.
- Saved albums are matched by barcode only: 51 of 143 weren't found in the dry run. Followed artists aren't copied.
- Review decisions live in the browser, so they have to be downloaded into `data/review-decisions.json` before migrating.

## Next steps

- Run migration for one playlist, check it in Tidal, then run the rest.
- Albums not found by barcode: search by title and artist, with a review step like tracks have.
- Research prices, audio quality and sourced notes for the other 6 platforms.
- Later: Apple Music (paid developer account), the AI Q&A over the sourced facts, listening-habit analysis, buy-and-own platforms.
