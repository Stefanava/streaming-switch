# Architecture

## Summary

Three local steps, each writing a file the next one reads, then an optional migration step that writes to Tidal. No server, database or hosting. The matcher is pure functions, so it's unit tested and evaluated without any API.

## Diagram

```mermaid
flowchart LR
  spotify[(Spotify API)] -->|PKCE sign-in, read-only| export[spotify-export.js]
  export --> library[data/library.json]
  library --> compare[compare-tidal.js]
  tidal[(Tidal API)] -->|app-only keys: ISRC lookup, then text search| compare
  compare --> matcher[matcher.js]
  compare --> results[data/results.json]
  results --> dashboard[Dashboard, static page]
  factors[dashboard/factors.json, sourced facts] --> dashboard
  dashboard -->|review decisions, weights| browser[(Browser local storage)]
  dashboard -->|saved as you choose, via serve.js| decisions[data/review-decisions.json]
  dashboard -->|question, via serve.js /ask| qa[src/qa.js: facts as a cited document, spend cap]
  qa -->|optional, paid| claude[Claude API]
  results --> migrate[migrate.js]
  decisions --> migrate
  migrate -->|dry run| plan[data/migration-plan.json]
  migrate -->|--apply, PKCE sign-in, POST only| tidalUser[(Tidal account)]
```

## Detail

- **Matching order:** ISRC lookup first (exact). If that fails, a text search for title and first artist, then grading on normalised title, artist overlap, version tags (live, remix, edit, acoustic, re-recording) and length within 3 seconds. Remasters and mono or stereo count as the same recording.
- **Grades:** exact, likely, needs review, missing. Only "needs review" asks the user.
- **Platform factors:** facts in `dashboard/factors.json`, each with a source URL and the date checked. The optional ranking (`dashboard/score.js`) puts each factor on a 0 to 1 scale, using a fixed scale where `factors.json` gives one (coverage 0 to 100%, friends yes or no). Other factors are scaled between the lowest and highest known values, but only once at least 3 platforms have one, since with two the scores can only be 0 or 100. The user's sliders weight the result. Ethics notes are shown, never scored.
- **Migration:** `migrate-plan.js` works out what to add (pure, unit tested). `tidal-user.js` signs in with PKCE, caches the token in `data/`, and can only POST. `migrate-apply.js` runs the plan in batches of 50 and saves progress after each request. Saved albums are matched by barcode, then by a title and artist search graded in `album-match.js`; different editions go to the dashboard for review. See decision 4.
- **Receipts and undo:** every `--apply` run saves a receipt (`receipts.js`) of what it added: new playlists, and only the liked songs and albums Tidal didn't already have. `tidal-undo.js` removes only what a receipt lists, and is the only module that can send DELETE. `undo.js` and the dashboard both preview before removing.
- **Other platforms:** `targets.js` lists the platforms you can switch to and their compare, migrate and undo scripts; only Tidal so far, and it's the default. The dashboard, server, plan (`targetIds`) and receipts (`target`, `targetId`) take the platform from there or from `results.json`, so adding one means writing its scripts and listing it, not changing the rest.
