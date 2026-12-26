# Prompt 01: Thin version of everything

## Goal

Build the smallest complete loop: a goal leads to a project, a step, an action and a result, and all of it lands in the log. It should run for a day without help. Each part may be simple, but none may be missing.

## Read first

- `docs/PLAN.md`: "Architecture", "How it decides what to do"
- `docs/measurements/`: which model fits which role

## Ask me before you start

- For the first character sheet. I fill in a copy of `characters/TEMPLATE.md`. Do not write one for me.

## Build

1. **The interface between body and mind.** A small set of requests ("do this skill", "stop", "what can you perceive") and events. Write it down in `docs/`. Everything in `mind/` must also run against a fake body.
2. **The skill contract.** Every skill states what it needs, how the game shows that it is finished, how long it may take, and how it stops cleanly. It returns a typed result with a reason for failure, never only "failed".
3. **About ten skills**, wrapped around Mindcraft's own: walk somewhere, collect, craft, smelt, place, eat, sleep, use a chest, defend or flee, and look around. Add more only if the day-long run needs them.
4. **A simple Director.** It wakes on events and once per Minecraft day. It gets the character sheet, its needs and recent events, and returns one goal with its reason and one project with a finish test. Save the goal and reason before anything acts on them.
5. **The Planner.** It holds one next action at a time. Check each action against the skill's needs before it runs. Danger interrupts it.
6. **The no-repeat rule.** The same action that just failed in the same place for the same reason is blocked until something has changed.
7. **Safe mode.** If the models stop answering, the character finishes or stops its action, goes home if it has one, and does simple chores.
8. **A window into its mind.** A local web page with the current goal and reason, project, step, action, needs, health, last events and the model queue. We will use it for debugging every day.

## Done when

- [ ] It ran for 24 hours without help.
- [ ] A check over the whole log shows that every action traces back to a goal. Show me the check and its result.
- [ ] Its death rate per real day is measured, with the cause of each death. This is the number prompt 02c has to beat.
- [ ] Unplugging the network put it in safe mode, and plugging it back in continued the same life.
- [ ] I can open the web page and say what it is doing and why.

## Not in this phase

Conversation, long-term memory, first impressions, building houses.

## Watch out for

The Director will probably choose dull goals, because it has no tastes or memories yet. Do not fix that by adding example goals to its prompt. Prompts 03a and 03b solve it.
