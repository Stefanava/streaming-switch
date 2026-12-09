# 5. Q&A answers only from sourced facts, on a capped budget

- **Date:** 9 Dec 2026
- **Status:** proposed (Stefan to review)

## Context

People want to ask questions in their own words ("is Tidal cheaper?") rather than read a table. A model will happily answer from its own knowledge, which may be out of date or wrong, and this project's rule is facts with sources only. Spend must stay under £5 a month with a hard stop.

## Decision

- The model gets the facts from `dashboard/factors.json` as one document, one block per fact, with citations switched on. The API returns which blocks were cited, so source links shown to the user come from the API, not from text the model wrote.
- The prompt says to use only the facts, cite every claim, say exactly "I don't have a sourced fact for that." when the facts don't cover it, and never recommend a platform.
- Code checks every answer: any number in it must appear in a fact it cited. Answers that fail are shown with a warning.
- Model: Claude Opus 5.5 at low effort, with refusal fallback on. About 2p a question (about 2,000 tokens in, a few hundred out), so roughly 250 questions a month fit under £5. Claude Haiku 5.5 would be about 40 times cheaper. `QA_MODEL` switches it; the eval set (`npm run evals:qa`) should pass before switching.
- Hard cap: `data/ai-spend.json` records spend per calendar month. A call is refused before it is sent if its worst case would pass `AI_MONTHLY_CAP_GBP` (default £5). Pounds convert at a deliberately low $1.25, so the cap errs on the safe side.
- The end-to-end check runs with no API key, so it can never spend money.

## Consequences

- Answers are only as good as the facts: prices and audio quality for 7 of 8 platforms, payouts (mostly estimates) and a few sourced notes. Anything else gets "no sourced fact".
- The dashboard box and every answer carry a disclaimer: for demonstration only, and facts may be out of date.
- The local cap only sees calls made from this machine. A spend limit on the API account is still needed as the real backstop.
- The eval set (14 cases) costs about 30p a run, so it runs by hand, not in CI. Raw responses are saved so grading can be changed and re-run free with `--regrade`.
- Grading is by rules (citations, numbers, set phrases), not by a second model. It catches made-up numbers and unsourced claims with a number in them, but not a made-up claim without one.
