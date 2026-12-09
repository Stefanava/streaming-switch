# streaming-switch

Goal: Help people decide which music streaming platform suits them before they move, comparing catalogue coverage, their listening, ethics (with cited sources) and other factors, then migrate their library.

Built from the idea-to-prototype template. This file holds only what Claude can't learn from the repo.

## How we work

- Start from a short goal. Fill gaps with the defaults below and ask only what can't reasonably be assumed.
- Plan before building (`/plan`). The plan lists the small assumptions made, so they're visible.
- Then carry on and build a simple prototype, not the full thing. Stop for approval only on risky or costly steps: paid services, deploying, deleting data. A hook enforces this for known commands.
- Log decisions that are expensive to reverse (stack, hosting, data model, which model to call) with `/log-decision`. Stefan reviews them.
- Keep docs current with `/write-docs`.
- Commit each working step without asking. Ask before anything public: creating or pushing to a public repo, publishing, deploying.

## Defaults

- Stack: Node.js. Front end in React or plain HTML where needed. Other languages are fine where they clearly fit; log the decision.
- Hosting: Fly, scale to zero. Supabase for data where needed.
- Budget: free tier, except model calls for the Q&A, capped at £5 a month (see decision 5). Nothing else may incur a charge.
- Testing: a few unit tests on the riskiest behaviour, one end-to-end check that the prototype works, and a small eval set in `evals/`. The matcher evals call no model and run on every push; the Q&A evals call the model, so they never run in CI or on a schedule. Run them only when the AI part changes (`src/qa.js`, `src/ai-budget.js`, the prompt or the eval cases), and ask Stefan first, with the expected cost. A hook asks too. Re-grading saved results (`--regrade`) is free and needs no approval.
- Docs: each opens with a short summary; detail below is fine. The README summarises everything in about a page.

## Calling outside APIs

Learned from the first project built with this template, where a run over 1,400 tracks kept stopping part way.

- Long runs save progress after each item and resume from it, and a second run retries only the items that failed.
- Every request has a timeout, and rate limits (429) wait for `Retry-After` instead of failing.
- `DEBUG=1` logs each request and response status, so a failure can be diagnosed without code changes.
- Save the raw results an API returned, so logic that judges them can be changed and re-run offline (a `regrade` script) without calling the API again.
- A `--limit N` option for a quick trial run before the full one.

## Writing style

- UK English, concise, plain. No em dashes, and no double hyphens standing in for them. Nothing that sounds like AI wrote it.
- Never overstate what has been built or tested.
