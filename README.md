# streaming-switch

Decide which music streaming platform suits you before you move: see what you'd keep, lose or need to check, weigh other factors with sourced facts, then migrate.

## Summary

- **What it does now:** exports your Spotify library, checks every track against Tidal's catalogue, and shows the result in a local dashboard. Each track is an exact match (same ISRC), a likely match, needs review (only a live, remix, edit or other version exists), or missing. You confirm or reject the uncertain ones. A platforms table compares 8 services on facts with sources, with an optional ranking from weights you set.
- **Status:** first prototype, run on a real library: of 1,394 tracks, 1,331 matched Tidal exactly by ISRC, 28 likely, 7 need review and 28 are missing.
- **Migration to Tidal (one playlist copied for real so far):** copies owned playlists, liked songs and saved albums. Dry run by default, add-only, new playlists unlisted, resumable. The dry run on the same library plans 38 playlists (849 tracks), 661 liked songs and 93 of 143 albums. See [decision 4](docs/decisions/0004-add-only-migration.md).
- **Architecture:** local Node scripts and a static page, no server or database. See [docs/architecture.md](docs/architecture.md).
- **Key decisions:** Spotify and Tidal first, ethics as cited facts only, add-only migration. See [docs/decisions/](docs/decisions/).
- **Cost:** nothing to run. See [docs/deploy-and-cost.md](docs/deploy-and-cost.md).
- **Limitations and next steps:** see [docs/next-steps.md](docs/next-steps.md).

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
npm run migrate -- --apply # copy everything
```

Migration needs `TIDAL_REDIRECT_URI` added to your Tidal developer app. "Needs review" tracks you accept in the dashboard are included: it saves your choices to `data/review-decisions.json` as you make them. Running migration again later adds any you accept afterwards.

## Tests

```bash
npm test                   # unit tests: matcher, comparison, Tidal parsing, ranking, migration plan and writer
npm run evals              # 21 hand-labelled tricky matches, 6 of them from a real library run
npx playwright install chromium && npm run test:e2e   # dashboard loads and review decisions update the counts
```

## How it was built

Started from [idea-to-prototype](https://github.com/Stefanava/idea-to-prototype), a template for getting from an idea to a reviewable prototype quickly, with decisions logged and cheap deployment by default.
