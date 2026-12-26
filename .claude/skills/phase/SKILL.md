---
name: phase
description: Run one build phase of the Minecraft inhabitant from its prompt file
argument-hint: "[phase, for example 00 or 02b]"
disable-model-invocation: true
---

Run phase `$ARGUMENTS`.

1. Find the file in `prompts/` whose name starts with `$ARGUMENTS-`. If there is none, list the files in `prompts/` and ask which one is meant.
2. Read that file completely. Then read `docs/PROGRESS.md`, `docs/DECISIONS.md`, `docs/FINDINGS.md`, and the sections of `docs/PLAN.md` that the prompt names.
3. Check in `docs/PROGRESS.md` that the earlier phases are done. If one is not, say which one and ask whether to go on.
4. Look at the code that already exists, so you extend it instead of rebuilding it.
5. Write a short plan: what you will build, in which order, how you will test each step in the real game, and what only the human can do. List the questions that block you.
6. Wait for approval. Then build, test and commit in small steps.
7. At the end, go through the "Done when" list one item at a time and show the evidence for each. Mark anything you could not test as not tested.
8. Update `docs/PROGRESS.md`, and `docs/FINDINGS.md` if you learned something that will matter later.
