# streaming-switch

Decide which music streaming platform suits you before you move: see what you'd keep, lose or need to check, weigh other factors with sourced facts, then migrate.

## Summary

- **What it does now:** a local dashboard in three steps. **Compare platforms** (facts only, touches nothing), **Your music** (how much of your library a platform has, and your calls on uncertain matches; read-only) and **Switch** (a preview of what would be added, then an add-only copy once you agree). Under the hood it exports your Spotify library and checks every track against Tidal's catalogue. Each track is an exact match (same ISRC), a likely match, needs review (only a live, remix, edit or other version exists), or missing. You confirm or reject the uncertain ones. A platforms table compares 8 services on facts with sources (price and audio quality for all 8, payout per stream for 7). Your current platform is pinned as the first row to compare against; the rest are sorted by how much of your music each has (checked ones first), then by price. There are no scores or weights: you weigh up the facts.
- **Status:** first prototype, run on a real library: of 1,394 tracks, 1,334 (96%) matched Tidal exactly by ISRC, 28 (2%) likely, 7 need review and 25 (2%) are missing.
- **Migration to Tidal:** copies owned playlists, liked songs and saved albums. Dry run by default, add-only, new playlists unlisted, resumable. Run on the same library on 9 Dec 2026 and read back from Tidal: 38 playlists with 853 of 867 tracks (98%), 660 of 681 liked songs (97%) and 138 of 144 albums (96%). See [decision 4](docs/decisions/0004-add-only-migration.md).
- **Q&A:** ask questions in your own words on the dashboard or with `npm run ask`. Answers come only from the sourced facts, with a link to each source, and say so when there is no fact. Uses a paid model, capped at £5 a month. See [decision 5](docs/decisions/0005-qa-over-sourced-facts.md).
- **Architecture:** local Node scripts and a dashboard on a small local server, no database or hosting. See [docs/architecture.md](docs/architecture.md).
- **Key decisions:** Spotify and Tidal first, ethics as cited facts only, add-only migration, Q&A from sourced facts on a capped budget. See [docs/decisions/](docs/decisions/).
- **Cost:** nothing to run, except the optional Q&A (about 2p a question, hard cap £5 a month). See [docs/deploy-and-cost.md](docs/deploy-and-cost.md).
- **Limitations and next steps:** see [docs/next-steps.md](docs/next-steps.md).

## Screenshots

Shown with the sample data that ships with the repo, so no real library is involved.

**1. Compare platforms.** Sourced facts for 8 platforms, with your current one pinned at the top. Nothing here touches your accounts.

![Compare platforms: a table of 8 streaming platforms with price, audio quality, mobile data, payouts and sourced notes](docs/screenshots/1-compare.png)

**2. Your music.** How much of your library the chosen platform has, and the uncertain matches you decide on. Read-only.

![Your music: the share of the library on Tidal, and a list of tracks where only another version exists, each with Close enough and Not the same buttons](docs/screenshots/2-your-music.png)

**3. Switch.** A preview of exactly what would be added, which you can narrow down, before anything changes.

![Switch: a preview of the playlists, liked songs and albums that would be added to Tidal, with a confirmation box before switching](docs/screenshots/3-switch.png)

*Illustration built from the sample data. Sample mode does not produce a switch preview, so this one was put together for the screenshot.*

## Run it

```bash
npm install
npm run dashboard          # http://localhost:3000, sample data until you run the two steps below
```

With your own library (needs free Spotify and Tidal developer apps, see `.env.example`):

```bash
cp .env.example .env       # fill in the keys
npm run export:spotify     # signs in to Spotify, writes data/library.json
npm run compare:tidal      # checks Tidal's catalogue, writes data/results.json
npm run dashboard
npm run migrate            # dry run: what would be copied to Tidal, changes nothing
npm run migrate -- --apply --playlist "Name"   # copy one playlist to try it
npm run migrate -- --apply # copy everything (or use the Switch step in the dashboard)
npm run undo               # list switches; add --receipt ID for a preview, then --apply to undo one
```

For the Q&A, add `ANTHROPIC_API_KEY` to `.env` and set a monthly spend limit on that account too:

```bash
npm run ask -- "Which has the higher audio quality, Spotify or Tidal?"
```

Migration needs `TIDAL_REDIRECT_URI` added to your Tidal developer app. "Needs review" tracks you accept in the dashboard are included: it saves your choices to `data/review-decisions.json` as you make them. Running migration again later adds any you accept afterwards.

**Undo.** Each switch saves a receipt in `data/switch-receipts.json` of exactly what it added: the playlists it created, and only the liked songs and albums that weren't already on Tidal. Undo (in the Switch step, or `npm run undo`) shows what it would remove, asks you to confirm, then removes only that, so anything you had before stays. Switches from before receipts existed can only undo the playlists they created. In the dashboard you can also choose what to copy, for example one small playlist to try it first. Anything an earlier switch already finished is left out of the preview, and a run that adds nothing leaves no receipt, so there's never an empty switch to undo.

## Tests

```bash
npm test                   # unit tests: matcher, comparison, Tidal parsing, platform order, migration plan and writer, Q&A citations and spend cap
npm run evals              # 21 hand-labelled tricky matches, 6 of them from a real library run
npm run evals:qa -- --yes # 14 Q&A cases: cites facts, says when there is none, makes nothing up (calls the model, about 30p)
npx playwright install chromium && npm run test:e2e   # the three steps, calls update the overlap, Switch adds nothing before you agree, Q&A without a key
```

## How it was built

Started from [idea-to-prototype](https://github.com/Stefanava/idea-to-prototype), a template for getting from an idea to a reviewable prototype quickly, with decisions logged and cheap deployment by default.
