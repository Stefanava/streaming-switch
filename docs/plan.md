# Plan: first prototype

_Written on 8 Dec 2026 and kept as it was. The project has since moved on: see the [README](../README.md) for what exists now._

## Goal

Show, for Stefan's own Spotify library, what he'd keep, lose or need to check if he moved to Tidal, in a dashboard that also lets him weigh other factors.

## Approach

- **Read the library.** A Node script signs in to Spotify (your own developer app, local login) and saves playlists, liked songs, saved albums and followed artists to a local JSON file.
- **Check Tidal's catalogue.** For each track, search Tidal with app-only keys (no Tidal account needed). Match on ISRC first, then on normalised title, artist and duration.
- **Grade each match.** Exact (same ISRC), likely (text match, duration within a few seconds), needs review (only a live, remix, remaster or other version found), or missing.
- **Dashboard.** A static page that reads the results file: coverage by playlist and by artist, the missing list, and a review list for uncertain matches where you confirm or reject each one.
- **Other factors.** A hand-written data file covering every platform in scope (Spotify, Apple Music, Tidal, Qobuz, Deezer, YouTube Music, Amazon Music, SoundCloud) with price, audio quality, artist pay notes, ownership and controversies. Every claim has a source link and a "last checked" date. Sliders weight them into a ranking, and there's a side-by-side view with no ranking.

## Assumptions

- Read-only. Nothing is written to Spotify or Tidal in this prototype. Migration comes next.
- No server and no deploy. The scripts run locally and the dashboard is a static page. Hosting can come later if it's worth showing online.
- Plain HTML and JavaScript for the dashboard, not React. It's one page built once, so React adds little.
- Matching is rule-based to start with. An AI model only comes in if the rules leave too many "needs review" cases, and only for those cases.
- Evals in this project test the matcher against a hand-labelled set of tricky tracks (live versions, remasters, same-titled songs by different artists), whether or not a model is used.
- Library data stays on your machine and is gitignored.

## Needs approval

- **Create a Spotify developer app.** It's free, but it needs your Spotify account (Premium is required for development mode). I can't do this for you.
- **Create a Tidal developer app** for catalogue search keys. Free, and needs a Tidal developer login, not a subscription.
- Confirm before any later step that writes to a streaming account (migration).

## Out of scope

- Migration, the AI Q&A, listening-habit analysis beyond your saved library, platforms other than Tidal in the catalogue check, and buy-and-own platforms.

## How we'll know it works

- Unit tests on the matcher: ISRC match, version detection, title normalisation.
- Evals: about 15 hand-labelled tricky tracks from your library, scored on whether each lands in the right grade.
- End-to-end: the dashboard loads the results file and shows coverage.
