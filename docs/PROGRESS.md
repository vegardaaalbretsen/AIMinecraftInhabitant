# Progress

Update this before you stop, so the next session can continue without asking.

## Now

- Current prompt: 00, in progress. Steps 1, 2, 4, 5 and 7 are built and unit-tested. Steps 3 and 6 are built but not yet tried for real. Steps 8 and 9 are not started.
- What works:
  - `body/` is Mindcraft at `a678dd2`. Every dependency is pinned, the lockfile is committed, and an install fails when a patch fails (checked with a broken patch: exit 1). Mindcraft's 89 unit tests pass.
  - Paper 1.21.11 build 133 is downloaded and its checksum checked. `npm run server` writes the appendix settings and stops at the EULA.
  - The event log (`mind/log.js`) is append-only, with triggers. The model queue (`mind/queue.js`) is tested with a fake model.
  - `npm run life` waits quietly while the server is down. `npm run status` and `npm run stop` work against it (checked without a server).
  - `npm test`: 29 project tests and 89 Mindcraft tests pass.
- What does not work yet, or is unchecked:
  - The server has not run, because the EULA is not accepted. So the settings read-back, the bot joining, and the 24-hour and reconnect tests have not happened.
  - IDUN timed out on 26 Dec 2026 (VPN not connected?), so there are no model measurements yet.
  - Steps 8 (clock) and 9 (capacity) are not written.
- Running in the background: nothing
- Next step: the human accepts the EULA in `worlds/test/eula.txt` and connects the VPN. Then: `npm run server`, `npm run server:settings`, `npm run life`, and `npm run measure`. Then steps 8 and 9.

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

