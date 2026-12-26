# Prompt 02b: Builder

## Goal

Let the character build things in its own style, on real ground, in survival. [Likely] This is the hardest skill in the project, so keep it separate and test it early.

## Read first

- `docs/PLAN.md`: "Add the skills that show personality" (the paragraph on the builder)
- `docs/FINDINGS.md`: block direction, camera

## Build

1. **A design is a description, not a list of blocks.** It holds the purpose, footprint, height, roof shape, materials, symmetry, openings and decoration. The mind will fill it in; this phase only has to carry it out.
2. **From design to blocks.** Code turns the description into exact blocks with the right direction, including stairs, slabs, doors and logs. The same description always gives the same result.
3. **Doing the work.** Choose and level the site, count the materials first, build in an order that works, use scaffolding and remove it again.
4. **Carrying on.** Building can stop at any moment, such as for danger, night, missing materials or a crash, and continue later.
5. **Checking.** Compare every block with the design and repair the differences.
6. **Looking at it.** Render the result with Mindcraft's camera and ask a model that takes images what is wrong with it. Allow a few repair rounds, then accept it.
7. **The reason for every block.** Log each placed block with its project and reason, so that anyone can later point at a wall and ask why it is there.

Support more than houses: also paths, walls, bridges, towers, rooms underground, gardens and fences.

## Done when

- [ ] Three clearly different houses stand on uneven ground, built in survival from three descriptions.
- [ ] One of them was finished after the process was killed halfway.
- [ ] I can name what each building is without being told.
- [ ] For ten blocks I point at, the log gives the project and the reason.

## Not in this phase

Taste. Do not give the builder a favourite style or default materials that would make every character build alike. If a description leaves something open, ask the caller.
