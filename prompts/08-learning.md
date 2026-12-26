# Prompt 08: Learning, after the demo

## Goal

The character gets better at what it often fails at. [Likely] Expect a modest gain, so measure it honestly.

## Read first

- `docs/PLAN.md`: "How it learns"
- The failures recorded in the final lives

## Build

1. **What goes wrong.** List the most common failures from the logs, with their reasons.
2. **Remedies.** When the same failure returns, the night shift writes a short rule: what triggers it, and what to do instead. Remove rules that do not help.
3. **New skills.** When a series of actions keeps working, a model turns it into a new skill that follows the contract.
4. **Isolation.** Model-written code runs in a container that can reach only the game server, never files, the network or the key. Show me how you tested that before the first new skill runs.
5. **Testing.** A new skill runs first in a copy of the world. It joins the library only after it works repeatedly, and leaves again if it starts to fail.

## Done when

- [ ] On a fixed set of tasks, it fails less often than before. Show both numbers and how uncertain they are.
- [ ] It used a skill it wrote itself in a later project.
- [ ] A deliberately harmful test skill could not reach anything outside the container.
