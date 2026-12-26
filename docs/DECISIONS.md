# Decisions

Newest first. Write one line on what was decided, one on why, and who decided.

## Decided

| Date | Decision | Why |
| --- | --- | --- |
| 26 Dec 2026 | Talker uses `Qwen/Qwen3.8-27B-FP8-instant`; the other roles keep the plan's models | Measured: it never reasons and answers in 0.6 s. See `docs/measurements/2026-12-26-models.md` |
| 26 Dec 2026 | The event log uses Node's built-in `node:sqlite`, with append-only enforced by triggers | No native package to build; Node 22.14 prints an experimental warning, which the scripts hide. Switch to `better-sqlite3` if it breaks |
| 26 Dec 2026 | Phase 00 tests use throwaway worlds `test`, `test2`, `test3` and bot names `Probe`, `Probe2`, `Probe3` | A character's first world and name are part of its life and must not be used for testing |
| 26 Dec 2026 | `minecraft-data` is 3.120.0, not the 3.97.0 its patch names | 3.97.0 has no 1.21.11 data, and Mineflayer 4.39.0 needs 3.114.0 or newer. The patch only touches 1.21.6 and applies cleanly |
| 26 Dec 2026 | This laptop (Windows 11, Ryzen 7 8845HS, 15 GB) runs the lives for now, over the NTNU VPN | The human's choice; revisit if capacity or the VPN fails |
| 26 Dec 2026 | One person builds | The human's answer |
| 26 Dec 2026 | Java 21 (Eclipse Temurin) installed system-wide with winget | Paper 1.21.11 needs Java 21; the human approved |
| 26 Dec 2026 | The 24-hour connection test no longer blocks phase 00. It runs alongside later phases, and its box is ticked when a life's log shows 24 hours connected without help | The human's choice. Later phases run long lives anyway, so the test costs no extra time |
| 26 Dec 2026 | Creeper damage is off | One creeper could ruin a week of building |
| 26 Dec 2026 | Nights are not skipped, and the character is free to stay up | It stays active for most of its life |
| 26 Dec 2026 | The server accepts connections only from its own computer | Names are not checked in offline mode |
| 26 Dec 2026 | A and A′ share first impressions | They are the same character at birth |
| 26 Dec 2026 | Two goals match only if both the aim and the kind of reason match | The reason makes a goal personal |
| 26 Dec 2026 | No fixed death limit in phase 2 | A low limit could block the project; compare with phase 1 instead |
| 26 Dec 2026 | Learning new skills waits until after the demo | The gain is small |
| 26 Dec 2026 | The human may not veto a goal | Otherwise the audience sees the human's taste |

## Open

Ask the human when a phase needs one of these. Do not choose silently.

| Question | Needed for | Default |
| --- | --- | --- |
| When is the demo? | 05 | None |
| What temperament does each character start with? | 01 | None. Copy `characters/TEMPLATE.md` |
| Which language does it speak? | 04 | The one the player writes in |
| What does death mean to it? | 01 | It respawns, remembers it and avoids the place for a while |
