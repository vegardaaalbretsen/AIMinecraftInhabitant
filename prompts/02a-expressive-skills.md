# Prompt 02a: Expressive skills

## Goal

Give the body the acts that let a personality show. Mindcraft can survive, but it cannot name a tool, write a sign or put something on display.

## Read first

- `docs/PLAN.md`: "Add the skills that show personality", "Personality"
- The skill contract from prompt 01, and Mineflayer's own documentation in `node_modules`

## Build

Each skill follows the contract and works in normal survival, with materials the character gathered itself.

1. **Name a thing** at an anvil. This includes having the anvil and the experience levels it costs.
2. **Write on a sign**, and read signs written by others.
3. **Put something on display** in an item frame, on a wall it chose, and take it back.
4. **Name an animal.** Name tags cannot be crafted in this version, so add a small datapack with a recipe. Show me the recipe first.
5. **Look after animals:** lead, feed, pen in, breed and shear.
6. **Colour things:** dye wool and other blocks.
7. **Lead someone:** walk ahead, wait when they fall behind, look back, and stop when they wander off.
8. **Give something** to a player, and notice when it receives something.
9. **Notice a loss:** compare what it remembers about its chests, animals and displayed things with what it finds, and log what is missing.

Build a small test world with a corner for each skill, so all of them can be tested again after every change.

## Done when

- [ ] Each skill works in at least 9 of 10 tries in the test world. (Starting value; tell me if it is unrealistic.)
- [ ] Each skill stops cleanly when interrupted halfway, without losing items.
- [ ] I have seen every skill once in the game.

## Not in this phase

Deciding when to use these skills. Do not connect any of them to a trait or a mood. The Planner simply gains new options.
