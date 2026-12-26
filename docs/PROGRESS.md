# Progress

Update this before you stop, so the next session can continue without asking.

## Now

- Current prompt: 00, in progress.
- What works, checked in the real game on 26 Dec 2026:
  - `npm run server:settings`: all 21 settings match the appendix. Game port and RCON listen only on 127.0.0.1.
  - Probe joins `test` and stays healthy. `npm run status` shows day, time, place, health and food.
  - Body process killed with taskkill: back in the game about 5 s later.
  - Server stopped for 40 s: one `kicked`, one `server_unreachable`, back in the game about 20 s after the server returned.
- What does not work, or is not done yet:
  - The model measurement is invalid. IDUN answered repeats from a cache (see FINDINGS). The tool now sends a different state in every call. It needs a new run of 189 calls, with the human's OK.
  - The 24-hour test, the five-minute server stop, and the human's own visit have not been done.
  - Steps 8 (clock) and 9 (capacity) are not written.
  - The `connected` and `spawned` events have no game time yet, because the bot does not know the time at that moment. Heartbeats do.
- Running in the background: nothing. The server and the life were stopped with `npm run stop`.
- Next step: rerun `npm run measure -- --yes` once approved. Then the human starts the 24-hour test in their own terminals. Then write steps 8 and 9.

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

