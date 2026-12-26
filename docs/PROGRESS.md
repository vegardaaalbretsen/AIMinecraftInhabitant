# Progress

Update this before you stop, so the next session can continue without asking.

## Now

- Current prompt: 01, in progress, on branch `phase_01`. Phase 00 is merged; its 24-hour item and the capacity test with two and three lives are still open.
- Phase 01, built and unit-tested (45 project tests, 89 Mindcraft tests, all pass), not yet run in the game:
  - Body: requests `do_skill`, `stop`, `perceive`, `skills`, `quit`; 12 skills under one contract; fair block search; events `damaged`, `danger`, `reflex_started`, `reflex_finished`. See `docs/INTERFACE.md`.
  - Mind (`mind/mind.js`, inside the supervisor): Director, Planner, no-repeat rule, safe mode. Every decision is logged first, chained goal → project → step → action → result.
  - Tools: `npm run window -- dev`, `npm run check:trace -- dev`, `npm run deaths -- dev`.
  - The life `dev` runs Halvor's sheet as `HalvorDev` on port 25568.
- Phase 01 next: the human sets `eula=true` in `worlds/dev/eula.txt`. Then run a short real test (server, life, window), fix what breaks, and hand the 24-hour run to the human. After that come the network-unplug test, `check:trace` and `deaths`.

### Phase 00 state

- Done, with evidence:
  - Settings read back from the running server: all match (`npm run server:settings`).
  - The bot rejoined after its process was killed (about 5 s) and after a 40 s server stop (about 20 s).
  - Model measurements: 189 calls, all valid, every request different. A recommendation for each role is in `docs/measurements/2026-12-26-models.md`. The Talker now uses `Qwen/Qwen3.8-27B-FP8-instant`.
  - Clock (`npm run test:clock`, `docs/measurements/2026-12-26-clock.json`):
    - The night is not skipped: 19.99 ticks/s while asleep.
    - It wakes by itself at tick 23461.
    - No phantoms when rested; phantoms 6.6 min into the night after 4.7 days awake. The exact threshold was not tested; Minecraft's rule is 3 days.
  - Capacity with one life: the server uses 1968 MB and 1.8 % of the processor, the body 151 MB and 0.2 %, the supervisor 41 MB. Only 1.3 GB of 15.7 GB was free, because Chrome, VS Code and Slack use about 5 GB.
  - The human visited Probe in the game, dug it out and spawned a zombie. self_defense fought it off (health 2.7, food 17 afterwards).
  - Five-minute server stop: the server was down from 17:09:52 to about 17:16:45 UTC (about 7 min). Probe rejoined by itself, with `connected` at 17:16:49 and the same health and food (events #49–#56 in `data/test/life.db`).
- Not done:
  - Capacity with two and three lives: `worlds/test2/eula.txt` and `worlds/test3/eula.txt` wait for the human.
  - The 24-hour test, which now runs alongside later phases (see DECISIONS).
- Fixed in phase 01: game time on `connected` and `spawned`, and damage and fights are logged.
- Running in the background: the `test` server and life, in the human's own terminals, since 16:00 UTC on 26 Dec.
- Capacity, when the human accepts the two EULAs: start `npm run server -- test2` and `npm run life -- test2` (and the same for test3), then `npm run capacity -- test test2` and `npm run capacity -- test test2 test3`.

## Phases

- [ ] 00 Prove the pieces
- [ ] 01 Thin version of everything
- [ ] 02a Expressive skills
- [ ] 02b Builder
- [ ] 02c Fair mining and staying alive
- [ ] 03a Memory and first impressions
- [ ] 03b Director, needs and mood
- [ ] 03c Replay tests
- [ ] 04 Talking
- [ ] 05 Trial life
- [ ] 06 The final lives
- [ ] 07 Rehearsal
- [ ] 08 Learning, after the demo

## Log

Add one entry per session: date, what changed, evidence, open problems.

### 26 Dec 2026, phase 00 session 1

- Answers: this laptop runs the lives for now, over the VPN; one person builds; Java 21 installed (Temurin 21.0.13 with winget).
- Built steps 1–7 apart from in-game checks. `minecraft-data` moved to 3.120.0 (see DECISIONS).
- The body does not use Mindcraft's `Agent`. It uses `initBot`, the reflexes and the modes through a small stand-in (`body/inhabitant/body.js`). Modes kept: self_preservation, unstuck, self_defense, and idle_staring (head movement only). All the others are off.
- Open: the EULA, the VPN, the in-game evidence, steps 8 and 9.

### 26 Dec 2026, phase 00 session 1, continued

- The server read-back passed. The bot joined, survived being killed, and survived a 40-second server stop.
- Fixed: the chat guard was installed before `bot.chat` existed; the version check used Paper's slow `/version`; the anti-xray setting caused a restart on every start.
- The first measurement (189 calls) was invalid because of IDUN's response cache. Its report was removed; the raw calls stay in `data/_measure/life.db`.

