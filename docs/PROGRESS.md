# Progress

Update this before you stop, so the next session can continue without asking.

## Now

- Current prompt: 02a, built and measured on branch `phase_02a`; next 02b and 02c.
- Phase 02a: every skill works in at least 9 of 10 tries in the `skills` world, and stopping one halfway loses nothing. See `docs/measurements/2026-12-26-skills.md`. Still open: the human has seen every skill once in the game (watch `npm run test:skills` in spectator mode on `skills`).
- Added in 02a: rename, write_sign, display, take_down, name_animal, leash, tie, unleash, bring, feed, breed, shear, dye_animal, give, lead, look_in, pick_up; the received and container_seen events; loss_noticed in the mind; signs, frames, name tags, wool and leads in perception. Mob griefing is on, with our plugin keeping creepers from breaking blocks. Name tags have a datapack recipe.
- `dev` runs Halvor and Toto with all of this since the restart on 26 Dec around 22:15.

### Phase 01 state

- Current prompt: 01, in progress, on branch `phase_01`. Phase 00 is merged; its 24-hour item and the capacity test with two and three lives are still open.
- Phase 01, built, unit-tested (48 project tests, 89 Mindcraft tests) and run in the game for about 25 minutes on 26 Dec:
  - The whole loop works in the real game. Director: one goal (#6, chosen by the model from Halvor's sheet), projects finished by game checks (#72 `carries 1 wooden_pickaxe`, #103 stone pickaxe). Planner: about 90 actions.
  - `npm run check:trace -- dev`: 85 of 85 actions trace back to a goal. PASS.
  - `npm run deaths -- dev`: 0 deaths in 0.4 hours (too short to mean anything).
  - The mind continued the same goal and project after five restarts (`mind_restored`).
  - Fixed during the run:
    - item names with `minecraft:`
    - no far view and no way to walk toward unseen places
    - the no-repeat rule unblocked by a growing view
    - empty `why` (now written first)
    - the Director using up 4000 tokens on reasoning (now 16000, in config)
    - the Planner likewise (now 8000)
    - the body stood still while the Director thought (the Director now runs beside the Planner)
    - shutdown waited for a model call
    - a `dig` skill for shaping rooms
    - exposed blocks within reach count as seen
- Not yet shown:
  - 24 hours without help (the human's terminals)
  - the network-unplug test (disconnect the VPN for 5 minutes; expect `safe_mode_entered`, then `safe_mode_left`)
  - a real death rate
  - the human reading the window
- Fixed after the first hour with Halvor and Toto together in `dev` (26 Dec, about 19:15-19:57):
  - Halvor tried to dig spots that were already empty about 20 times. The no-repeat rule let each try through because picking up drops changed his inventory. Each skill now says what can change a refusal (`retry_when`); for `dig` that is only where he stands and the day.
  - About 50 actions were cut off by the `self_preservation` reflex fleeing a creeper. The Planner never heard why and sent him straight back to the same dig six times, until the creeper blew him up (#831). Now the mind waits for the reflex to end, the Planner is told what it said, and the cut-off action is blocked for 90 s wherever he stands.
- Known weak spots:
  - After a finished project, the body waits 1–2 minutes for the Director.
  - `dig` does not pick up what it breaks. Drops get picked up when it walks over them.
- Next step: the human starts `npm run server -- dev`, `npm run life -- dev` and `npm run window -- dev` in their own terminals and leaves them for 24 hours. Then run `npm run check:trace -- dev` and `npm run deaths -- dev`.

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

