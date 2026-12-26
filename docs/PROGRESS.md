# Progress

Update this before you stop, so the next session can continue without asking.

## Now

- Current prompt: 00, in progress.
- Done, with evidence:
  - Settings read back from the running server: all match (`npm run server:settings`).
  - The bot rejoined after its process was killed (about 5 s) and after a 40 s server stop (about 20 s).
  - Model measurements: 189 calls, all valid, every request different. A recommendation for each role is in `docs/measurements/2026-12-26-models.md`. The Talker now uses `Qwen/Qwen3.8-27B-FP8-instant`.
  - Clock (`npm run test:clock`, `docs/measurements/2026-12-26-clock.json`):
    - The night is not skipped: 19.99 ticks/s while asleep.
    - It wakes by itself at tick 23461.
    - No phantoms when rested; phantoms 6.6 min into the night after 4.7 days awake. The exact threshold was not tested; Minecraft's rule is 3 days.
  - Capacity with one life: the server uses 1968 MB and 1.8 % of the processor, the body 151 MB and 0.2 %, the supervisor 41 MB. Only 1.3 GB of 15.7 GB was free, because Chrome, VS Code and Slack use about 5 GB.
- Not done:
  - Capacity with two and three lives: `worlds/test2/eula.txt` and `worlds/test3/eula.txt` wait for the human.
  - The 24-hour test (started 16:00 UTC on 26 Dec in the human's own terminals) and the five-minute server stop.
  - Done since: the human visited Probe in the game.
  - The `connected` and `spawned` events have no game time.
- Running in the background: the `test` server and life, in the human's own terminals (24-hour test).
- Next step: once the human accepts the two EULAs, start `npm run server -- test2` and `npm run life -- test2` (and the same for test3), then `npm run capacity -- test test2` and `npm run capacity -- test test2 test3`. Then the human runs the 24-hour test.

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

