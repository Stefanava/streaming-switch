# Architecture

## Summary

Three local steps, each writing a file the next one reads. No server, database or hosting. The matcher is pure functions, so it's unit tested and evaluated without any API.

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
```

## Detail

- **Matching order:** ISRC lookup first (exact). If that fails, a text search for title and first artist, then grading on normalised title, artist overlap, version tags (live, remix, edit, acoustic, re-recording) and length within 3 seconds. Remasters and mono or stereo count as the same recording.
- **Grades:** exact, likely, needs review, missing. Only "needs review" asks the user.
- **Platform factors:** facts in `dashboard/factors.json`, each with a source URL and the date checked. The optional ranking min-max scales each factor across platforms that have a value, ignores factors where every platform is equal, and weights them by the user's sliders. Ethics notes are shown, never scored.
