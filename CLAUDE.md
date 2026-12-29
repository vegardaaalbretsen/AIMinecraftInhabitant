# Minecraft inhabitant

One AI character lives as its own player on a private Minecraft server. It chooses its own goals, remembers its life and can say no. The result is a live demo for Cogito that shows what the character chose to do with its life.

The full design is in `docs/PLAN.md`. This file holds what you need in every session.

## How to work here

1. Work on one phase at a time. Each phase has a prompt in `prompts/`. The human starts one with `/phase 00`.
2. Before a phase, read its prompt, the plan sections it names, `docs/PROGRESS.md`, `docs/DECISIONS.md` and `docs/FINDINGS.md`.
3. Start with a short written plan. Ask only the questions that block you, then wait for approval before you write code.
4. Build in small steps. Run the tests and commit after each one.
5. Read the real source before you use a Mindcraft or Mineflayer function. Never guess a name.
6. A phase is done when its "Done when" list has passed in the real game. Unit tests alone are not enough. Show the evidence: log lines, numbers or a screenshot.
7. If a test takes hours, do not start it from Claude Code. It must run outside Claude Code, in a terminal the human starts or as a system service. Give the human the exact command to start it and tell them how to check on it, then stop. Do not report a result you have not seen.
8. If the plan turns out to be wrong, say so, propose a change, and record the outcome in `docs/DECISIONS.md`.
9. Before you stop, update `docs/PROGRESS.md`: what works, what does not, what to do next.

## Rules that must never break

1. **Never write goals for it.** No goal list, goal type or favourite thing may appear in code, configuration or a model prompt. The examples in the plan (sheep, a named pickaxe, a swamp) are for people. If they reach the Director's prompt, the character will copy them and the project has failed.
2. **Never forbid a goal either.** Bosses, achievements and progress are as welcome as anything else.
3. **One owner per decision.** Only the Director changes the dream and the goals; the dream only after something large. Only the Strategist changes the plan that leads to them. Only the Planner chooses actions. The Talker cannot act.
4. **Nothing else may choose for it.** Turn off every automatic Mindcraft behaviour that is a choice, such as hunting. Keep only the reflexes that keep it alive.
5. **Success comes from the game state**, never from a model's opinion.
6. **Record first, act second.** First impressions, tastes, goals and reasons are saved before they are used. The event log is only ever added to.
7. **Fair play.** No commands, teleporting or creative mode. It may not find or use anything a player could not have seen.
8. **One queue for all model calls.** At most 10 in parallel, with one slot kept for the Talker. Log the full input and output of every call.
9. **Model names, addresses and limits live in one configuration file**, because IDUN changes its models.
10. **Body and mind stay separate.** The mind reaches the body only through one small interface, so each can be tested with a fake of the other.
11. **It survives anything.** After a crash, a restart or a lost connection, it continues the same life. If the models stop answering, it goes home and stays safe.
12. **Model-written code never runs** before prompt 08. Mindcraft's `allow_insecure_coding` stays `false`.

## Protecting the computer and the character

- The IDUN key is in `.env`. Never open, print, log or commit that file.
- The Minecraft server accepts connections only from this computer (`127.0.0.1`). Names are not checked in offline mode, so an open port would let anyone join as the operator.
- Ask before you accept the Minecraft EULA, install system software, download a plugin, or change anything outside this folder.
- Never delete or overwrite anything in `worlds/` or `data/` without asking. Those folders hold a character's life, and it cannot be recreated.

## Stack

- Node.js 22, JavaScript ES modules with JSDoc types. This matches Mindcraft and needs no build step.
- One SQLite database per character. Embeddings are stored in it and compared in code, so no separate vector database is needed.
- Java 21 and Paper 1.21.11, both pinned.
- Node's built-in test runner. Unit tests never call IDUN; they use a fake model.

Suggest something else only if one of these fails, and say why.

## Layout

| Folder | Holds |
| --- | --- |
| `body/` | The Mindcraft fork: connection, reflexes, skills, camera |
| `mind/` | Director, Strategist, Planner, Talker, night shift, needs, tastes, memory, model queue |
| `server/` | Paper setup, start and stop scripts, datapack, backups |
| `characters/` | One temperament sheet per character. Never a goal |
| `tools/` | Measuring models, replay tests, time-lapse, health report |
| `config/` | Models, limits and settings, without secrets |
| `worlds/`, `data/` | Worlds, databases and logs. Not in Git |
| `docs/` | Plan, decisions, findings, progress, measurements |
| `prompts/` | One prompt per phase |

## Commands

Create these in prompt 00 and keep this list correct.

| Command | Does |
| --- | --- |
| `npm test` | Unit tests, without network |
| `npm run server` | Starts the Minecraft server |
| `npm run server:settings` | Reads every setting back from the running server and compares it with the plan |
| `npm run board` | The control board, http://127.0.0.1:8080: start and stop servers and people with buttons, read their terminals, and see what a person is choosing now, what it weighed, its goal, plan and long road, and every thought of every part of its mind as it comes. What it starts keeps running when the board closes |
| `npm run life` | Starts a character and keeps it running |
| `npm run status` | Shows health, current goal, last events and the model queue |
| `npm run stop` | Saves and stops everything cleanly. `npm run stop -- <life>` stops only that life and leaves its server running; add `--server` to stop that server too |
| `npm run measure` | Measures every model in the configuration (add `-- --yes` to make the calls) |
| `npm run test:clock` | Tests nights, waking at dawn and phantoms in the `test` world (about 25 min) |
| `npm run capacity -- <lives>` | Samples memory and processor load of running lives |
| `npm run window -- <life>` | A local web page that shows the goal, reason, project, step, action, needs, health, last events and the model queue |
| `npm run check:trace -- <life>` | Checks the whole log: every action traces back to a goal, or to safe mode |
| `npm run observe -- <life> <life> … [--hours h] [--every minutes]` | An observer flies over where they live, takes pictures, compares them with their logs and writes a report for people in `data/_observer/latest.html`, with what has changed since its last report. With `--every 60` it goes round once an hour until Ctrl+C. It tells the characters nothing (1 model call, about 1 min) |
| `npm run memory -- <life>` | Opens a page with its diary, tastes and facts; click a line for the events behind it |
| `npm run ask -- <life> "question"` | Asks a character about its past; prints the events behind the answer |
| `npm run deaths -- <life>` | Deaths per real day, with the cause of each |
| `npm run test:build -- <design> [--at x,z] [--kill-after s]` | Builds a test design from `tools/designs/` in the `skills` world, then photographs it for the build critic |
| `npm run why -- <life> x y z` | Why is this block here: its part of the design, the action, the project and the goal |
| `npm run vision:check` | Checks that the build critic's model can see a picture (one call) |
| `npm run test:mining -- hidden` | Ore hidden beside its tunnel, in the `mining` world: it must not know of it, and must notice what it passes (start `npm run server -- mining` first) |
| `npm run test:mining -- find` | Prospects in natural terrain until it has iron and diamonds (25 min at most) |
| `node tools/plan-test.js [minutes] [x] [z] [log]` | A test person plans and builds a hut from bare hands in `dev` (about 10 to 25 min) |
| `node tools/creeper-test.js [x] [z] [times]` | Closing in with a creeper about, in `dev` (about 1 min) |
| `node tools/fight-test.js [x] [z] [times]` | Fights a skeleton and a zombie, breaking off late and early, in `dev` (about 30 s a round) |
| `node tools/room-test.js [x] [z]` | Closes rooms of several sizes, and tries beds in walls, under planks and in the open, in `dev` (about 1 min) |
| `node tools/site-test.js [x] [z]` | Clears a messy plot and begins a building with one load, in `dev` (about 2 min) |
| `node tools/tidy-test.js [x] [z]` | Takes down a pillar, picks up what lies about, goes in by the door, leaves its walls whole and mends a hole, in `dev` (about 1 min) |
| `node tools/look-test.js [character] [x] [z]` | Looks at a hut with a hole, no door and a pillar beside it, in `dev`, with a real picture (one model call, about 1 min) |
| `node tools/house-test.js [x] [z]` | Is shot at in its own hut, with a hole in the wall and no door: it closes the hut and builds no cell in it, in `dev` (about 1 min) |
| `node tools/river-test.js [x] [z] [times]` | Is caught by drowned in a river under a rock wall and gets out by the low bank, in `dev` (about 30 s) |
| `node tools/growing-test.js [x] [z]` | Sows, harvests, and leads cows into a pen with food in the hand, in `dev` (about 1 min) |
| `node tools/bed-test.js [x] [z]` | Sleeps, puts everything away and fights back, in `dev`, at night (about 30 s) |
| `node tools/home-test.js [x] [z]` | Builds walls and a roof round a bed, a full chest and a furnace, in `dev` (about 2 min) |
| `node tools/furnish-test.js [x] [z]` | Builds a room with its bed, chest and furnace in it, the bed standing outside at first, in `dev` (about 3 min) |
| `node tools/tree-test.js [x] [z] [log] [trees]` | Fells trees in `dev` and counts what is left standing (about 30 s a tree) |
| `node tools/night-work-test.js [x] [z]` | Crafts, cooks and quarries while closed in, in `dev` (about 3 min) |
| `node tools/talk-test.js <life> --file <lines>` | Talks with a character on a copy of its life: one conversation a line, `+` goes on with the last (makes model calls) |
| `node tools/hear-test.js [x] [z]` | Hearing, speaking, private messages and following with two test players, in `dev` (about 1 min) |
| `node tools/perceive-time.js [x] [z]` | How long one look at the world takes, in `dev` (about 1 min) |
| `node tools/hunt-test.js [x] [z] [what:direction,…]` | Tests hunting, closing in and searching in `dev` (about 3 min) |
| `node tools/shelter-test.js <biome> [x] [z] [spots]` | Tests closing in on several spots of a landscape in `dev` (about 2 min) |
| `node tools/dream-trial.js <life> [times] [--data dir]` | What a character would dream of now; writes nothing into its life (makes model calls) |
| `node tools/drawing-trial.js <life> [--data dir] ["a wish"]` | What a character draws at the drawing table, sheet by sheet; writes nothing into its life (makes model calls) |
| `node tools/choose-test.js [times]` | Ten invented situations for both characters (makes model calls) |
| `node tools/replay.js <life or copy> <character> <other> [decisions] [times] [parallel]` | The replay test, rules in `docs/REPLAY.md` (makes model calls) |
| `npm run test:skills` | Tests the skills 10 times each, plus once stopped halfway, in the `skills` world (about 20 min; start `npm run server -- skills` first) |
