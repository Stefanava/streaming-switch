# Next steps and known limitations

## Summary

First real run (9 Dec 2026), Stefan's library against Tidal: 1,394 unique tracks, 1,331 exact, 28 likely, 7 need review, 28 missing. The most useful next step is researching the platform facts, since the coverage side now works.

## Known limitations

- Spotify only lets personal apps read playlists you own or collaborate on, so followed playlists (including Spotify's own) are listed but not checked.
- 15 of the 21 eval cases were written alongside the matcher. 6 come from the first real run, including two matcher mistakes it caught ("Original Mix" treated as a remix, and a 4-second length difference).
- Tidal changed its search API in mid-2026; the code uses the current `filter[query]` form. 3 tracks hit a Tidal 400 error on `/tracks` that isn't understood yet.
- The platforms table has almost no facts yet: prices, audio quality and notes need researching with sources.
- Spotify always shows 100% "your music available", because it's the source. That's correct (staying keeps everything) but it means coverage always favours staying.
- The ranking leaves out any factor without a fixed scale until at least 3 platforms have a value, so for now it scores only coverage and friends.

## Next steps

- Research prices, audio quality and sourced notes for all 8 platforms.
- Migration to Tidal (needs Tidal user sign-in, which the API supports with PKCE).
- Later: Apple Music (paid developer account), the AI Q&A over the sourced facts, listening-habit analysis, buy-and-own platforms.
