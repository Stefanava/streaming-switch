# streaming-switch

Decide which music streaming platform suits you before you move: see what you'd keep, lose or need to check, weigh other factors with sourced facts, then (later) migrate.

## Summary

- **What it does now:** exports your Spotify library, checks every track against Tidal's catalogue, and shows the result in a local dashboard. Each track is an exact match (same ISRC), a likely match, needs review (only a live, remix, edit or other version exists), or missing. You confirm or reject the uncertain ones. A platforms table compares 8 services on facts with sources, with an optional ranking from weights you set.
- **Status:** first prototype. Matcher, dashboard and tests work on sample data. The Spotify and Tidal scripts are written but not yet run against the real APIs.
- **Read-only:** nothing is changed on any account. Migration comes next.
- **Architecture:** local Node scripts and a static page, no server or database. See [docs/architecture.md](docs/architecture.md).
- **Key decisions:** Spotify and Tidal first, ethics as cited facts only. See [docs/decisions/](docs/decisions/).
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
```

## Tests

```bash
npm test                   # unit tests: matcher, comparison, Tidal response parsing
npm run evals              # 15 hand-labelled tricky matches (live, remix, covers, same title by another band)
npx playwright install chromium && npm run test:e2e   # dashboard loads and review decisions update the counts
```

## How it was built

Started from [idea-to-prototype](https://github.com/Stefanava/idea-to-prototype), a template for getting from an idea to a reviewable prototype quickly, with decisions logged and cheap deployment by default.
