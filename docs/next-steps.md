# Next steps and known limitations

## Summary

First real run (9 Dec 2026), Stefan's library against Tidal: 1,394 unique tracks: 1,334 exact (96%), 28 likely (2%), 7 need review, 25 missing (2%). The whole library was migrated to Tidal on 9 Dec 2026 and checked by reading it back: 38 unlisted playlists with 853 of 867 tracks (98%), 660 of 681 liked songs (97%) and 138 of 144 saved albums (96%). Albums the barcode missed are now found by title and artist search, bringing saved albums to 138 of 144 (96%) after Stefan accepted the 2 different editions.

## Known limitations

- Spotify only lets personal apps read playlists you own or collaborate on, so followed playlists (including Spotify's own) are listed but not checked.
- 15 of the 21 eval cases were written alongside the matcher. 6 come from the first real run, including two matcher mistakes it caught ("Original Mix" treated as a remix, and a 4-second length difference).
- Tidal changed its search API in mid-2026; the code uses the current `filter[query]` form.
- Price and audio quality are now researched for 7 of 8 platforms (88%), checked 9 Dec 2026. Gaps: no confirmed UK price for YouTube Music, and nothing yet for SoundCloud. Tidal's and Deezer's prices come from What Hi-Fi, not their own pages.
- Payout per stream is shown but not scored: only Qobuz (audited) and Apple (its own 2021 statement) publish a figure. The other 5 are industry estimates from a single source.
- Ranking still needs catalogue coverage, which is only checked for Tidal, so only Spotify and Tidal can get a score.
- Spotify always shows 100% "your music available", because it's the source. That's correct (staying keeps everything) but it means coverage always favours staying.
- The ranking leaves out any factor without a fixed scale until at least 3 platforms have a value, so for now it scores only coverage and friends.

- The first full run stopped part way: Tidal refuses a whole batch if any item is already in the collection. Fixed, and the resumed run finished without repeating anything.
- The Q&A is built and unit tested with a fake model, but has not answered a real question yet: it needs an API key, then `npm run evals:qa -- --yes` to see how it does.
- The Q&A answers only from the facts, so questions beyond price, quality, payouts and the few notes get "no sourced fact".
- The Q&A spend cap is checked on this machine only; the API account's own spend limit is the real backstop.
- 6 saved albums aren't on Tidal under the same title and artist. Followed artists aren't copied.

## Next steps

- Confirm YouTube Music's UK price and research SoundCloud.
- Add an API key, run the Q&A evals, and compare Opus 5.5 with Haiku 5.5 on them (about 40 times cheaper per question).
- Later: Apple Music (paid developer account), listening-habit analysis, buy-and-own platforms.
