---
description: Write a short plan before building anything non-trivial. Use before starting a feature, a prototype, or any change that touches several files.
---

Write `docs/plan.md` (replace the previous plan, git keeps history) with these sections, each kept short:

- **Goal:** one line.
- **Approach:** a few bullets on what will be built and how.
- **Assumptions:** the small calls you made without asking. Be explicit, so the user can override them.
- **Needs approval:** anything risky or costly (paid services, deploying, deleting data, large model usage). Stop and ask before doing these.
- **Out of scope:** what this plan deliberately leaves out.
- **How we'll know it works:** the tests or checks.

Then carry on with the work unless something is under "Needs approval".
