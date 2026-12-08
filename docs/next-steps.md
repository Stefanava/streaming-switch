# Next steps and known limitations

## Summary

The most important gap is that the Spotify and Tidal scripts haven't been run against the real APIs yet. The most useful next step is running them on Stefan's library and adding real tricky tracks to the evals.

## Known limitations

- Spotify only lets personal apps read playlists you own or collaborate on, so followed playlists (including Spotify's own) are listed but not checked.
- The eval cases were written alongside the matcher, so 15/15 says little until real cases from your library are added.
- Tidal response parsing is based on its published API spec and a unit test with a fake response, not a live call.
- The platforms table has almost no facts yet: prices, audio quality and notes need researching with sources.
- Spotify always shows 100% "your music available", because it's the source.
- The ranking uses simple min-max scaling, so with only two platforms per factor the scores are 0 or 100.

## Next steps

- Create the Spotify and Tidal developer apps, run the export and comparison, and fix whatever the real APIs return.
- Research prices, audio quality and sourced notes for all 8 platforms.
- Add real tricky tracks from the first run to `evals/cases.json`.
- Migration to Tidal (needs Tidal user sign-in, which the API supports with PKCE).
- Later: Apple Music (paid developer account), the AI Q&A over the sourced facts, listening-habit analysis, buy-and-own platforms.
