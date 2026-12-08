---
description: Start a new project from a short goal. Use when the user gives an idea or goal for this project and nothing is built yet.
disable-model-invocation: true
---

Turn the goal in CLAUDE.md (and anything the user adds) into a first reviewable prototype.

1. Read CLAUDE.md for the goal and defaults.
2. List what you'd need to know. For each item, use the template default or a reasonable assumption. Ask the user only about items you genuinely can't assume, in one short message, and wait for those answers.
3. Run the `/plan` skill.
4. Build the simplest prototype that shows the idea working. Skip anything not needed to judge whether the idea is worth pursuing.
5. Add the testing defaults from CLAUDE.md, aimed at the riskiest behaviour.
6. Log any expensive-to-reverse decisions with `/log-decision`.
7. Run `/write-docs`.
8. Tell the user what to look at, how to run it, and which assumptions most need checking.
