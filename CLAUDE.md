# streaming-switch

Goal: Help people decide which music streaming platform suits them before they move, comparing catalogue coverage, their listening, ethics (with cited sources) and other factors, then migrate their library.

Built from the idea-to-prototype template. This file holds only what Claude can't learn from the repo.

## How we work

- Start from a short goal. Fill gaps with the defaults below and ask only what can't reasonably be assumed.
- Plan before building (`/plan`). The plan lists the small assumptions made, so they're visible.
- Then carry on and build a simple prototype, not the full thing. Stop for approval only on risky or costly steps: paid services, deploying, deleting data. A hook enforces this for known commands.
- Log decisions that are expensive to reverse (stack, hosting, data model, which model to call) with `/log-decision`. Stefan reviews them.
- Keep docs current with `/write-docs`.

## Defaults

- Stack: Node.js. Front end in React or plain HTML where needed. Other languages are fine where they clearly fit; log the decision.
- Hosting: Fly, scale to zero. Supabase for data where needed.
- Budget: free tier only. Nothing may incur a charge.
- Testing: a few unit tests on the riskiest behaviour, one end-to-end check that the prototype works, and a small eval set in `evals/`. Run evals when prompts or model settings change, not on every deploy.
- Docs: each opens with a short summary; detail below is fine. The README summarises everything in about a page.

## Writing style

- UK English, concise, plain. No em dashes. Nothing that sounds like AI wrote it.
- Never overstate what has been built or tested.
