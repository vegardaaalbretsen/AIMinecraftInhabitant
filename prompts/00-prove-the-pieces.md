# Prompt 00: Prove the pieces

## Goal

Prove that every outside piece works, and measure what the plan only assumes. No personality and no goals yet. A surprise found now is cheap; the same surprise in the final week costs a life.

## Read first

- `docs/PLAN.md`: "What the IDUN key gives you", "World and interface", "Appendix: settings and formula"
- `docs/FINDINGS.md`: all of it

## Ask me before you start

1. Which computer will run this, and which operating system, memory and processor it has.
2. Whether that computer is on NTNU's network or uses the VPN.
3. How many people will work on the code.

## Build

1. **The project.** Create the layout from `CLAUDE.md`. Copy Mindcraft into `body/` at the commit named in `docs/FINDINGS.md`, keep its licence, and note its origin. Pin every dependency to an exact version, commit the lockfile, and make the install fail loudly when a patch fails. Then run Mindcraft's own unit tests.
2. **The Minecraft server.** Scripts that download Paper 1.21.11, apply every setting from the plan's appendix, and start and stop it cleanly. It accepts connections only from this computer. Read the settings back from the running server and show me the list.
3. **A body that does nothing by itself.** The bot joins, stays connected and keeps its reflexes. Every automatic behaviour that is a choice is off, along with the hello message, the narration and the skin command.
4. **The event log.** An SQLite database that is only ever added to. Each entry has the real time, the Minecraft day and time, the place, the kind of event, its details, and a link to the event that caused it. Everything later depends on this, so design it with care and show me the design first.
5. **The model queue.** One place for all model calls: priorities in the order given in the plan, at most 10 in parallel, one slot kept for the Talker, timeouts, careful retries, and a clear "models unavailable" state. Log the full input and output of each call. Test it with a fake model.
6. **The measurements.** Ask the IDUN address which models it offers. For each candidate in the plan, measure the time to the first words and the total time, how often it returns a valid structured answer, and how both change when eight calls run at once. Tell me how many calls you will make before you start. Save the table in `docs/measurements/`, and recommend one model per role.
7. **The supervisor.** It keeps the character connected for as long as it should live, however long the server or the network is gone. `npm run status` shows its health.
8. **The clock.** Test in the running world that nights are not skipped, that the bot gets up at dawn after sleeping, and how seldom it can sleep before phantoms appear.
9. **The capacity.** Run one, two and three servers with one bot each. Report memory and processor load, and say honestly whether three lives fit.

## Only I can do

- Put the key in `.env` and connect to the VPN.
- Accept the Minecraft EULA. Ask me; do not accept it for me.
- Join with my own game and look around.

## Done when

- [ ] The bot stayed connected for 24 hours untouched.
- [ ] It came back by itself after I stopped the server for five minutes, and after its process was killed.
- [ ] It got up at dawn by itself.
- [ ] Every candidate model has measured numbers, and each role has a recommended model.
- [ ] The settings that the server reports match the appendix.
- [ ] I have visited it in the game.

## Not in this phase

Goals, planning, chat, memory beyond the event log, and any new skill.
