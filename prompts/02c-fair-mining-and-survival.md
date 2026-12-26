# Prompt 02c: Fair mining and staying alive

## Goal

The character finds things the way a player does, and it survives well enough to have a long life.

## Read first

- `docs/PLAN.md`: "Finding ore without seeing through walls", "Decide how time runs", "Build phases"
- The death statistics from prompt 01

## Build

1. **One filter for perception.** Every search for blocks, animals, monsters or players goes through one place that answers "could a player have noticed this?". Mindcraft's own searches must not go around it. Things it saw earlier may be remembered, but only as it last saw them.
2. **Hidden ore stays hidden.** Turn on Paper's anti-xray with a height limit that covers all ore. Check line of sight for ore that is open to a cave.
3. **Prospecting.** Explore caves, and dig a branch mine when there are none. Light the way, mark the way back, and turn around in time.
4. **Life after dark.** Work that is possible indoors or underground at night, and going home before it gets dangerous when it wants to.
5. **After a death.** Respawn, decide whether fetching its things is worth the risk, and carry on. Remember the place as dangerous.
6. **Fewer deaths.** Look at the causes measured in prompt 01 and fix the most common ones first, one at a time. Measure after each fix, because fixes can make things worse.

## Done when

- [ ] In a test world with ore hidden next to its tunnels, it never walked or dug straight towards ore it could not have seen.
- [ ] It found iron and diamonds by exploring.
- [ ] It dies clearly less often than in prompt 01. Show both numbers, measured the same way.
- [ ] It recovered from every death by itself, with no lost life and no endless loop.
- [ ] It ran for 24 hours with all new skills available.

## Not in this phase

Making it fearless or perfect. A death it remembers is part of its story.
