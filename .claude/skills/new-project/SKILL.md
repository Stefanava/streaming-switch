---
description: Start a new project from a short goal. Use when the user gives an idea or goal for this project and nothing is built yet.
disable-model-invocation: true
---

Turn the goal in CLAUDE.md (and anything the user adds) into a first reviewable prototype.

1. Read CLAUDE.md for the goal and defaults.
2. List what you'd need to know. For each item, use the default in CLAUDE.md or a reasonable assumption, and don't ask about those: they go in the plan's assumptions, where the user can override them. Ask only about things no default covers and that would change what gets built (who it's for, which accounts or data it needs). If there's nothing like that, don't ask at all. Otherwise ask in one short message and wait.
3. Run the `/plan` skill.
4. Build the simplest prototype that shows the idea working. Skip anything not needed to judge whether the idea is worth pursuing.
5. Add the testing defaults from CLAUDE.md, aimed at the riskiest behaviour.
6. Log any expensive-to-reverse decisions with `/log-decision`. Following a CLAUDE.md default isn't one.
7. Run `/write-docs`.
8. Commit the work.
9. Tell the user what to look at, how to run it, and which assumptions most need checking.
