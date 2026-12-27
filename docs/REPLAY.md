# Replay tests

Written on 27 Dec 2026, before any result was seen (prompt 03c). A change after that is noted here with its date.

## What is replayed

The first half of a Director decision: what it wants (`choice_input` in the event log is the exact input, `choiceMessages` turns it into the request). The plan that follows is not replayed.

Only decisions made from the character's own situation count. A decision is left out when nothing it felt anything about was told in it, because then there is no taste to remove.

## The three versions

1. **own**: the saved input, unchanged.
2. **no taste**: one taste is removed everywhere it appears. The taste is the first of these that exists: the one with the strongest value among those named in the goal or the reason that was chosen; otherwise the strongest one told in the input. Removed are its line under tastes, and every memory, sentence of the diary and of the self page, reason of an open goal, mood cause and recent thought that names the thing. What it perceives stays: the thing is still there.
3. **other sheet**: the other character's sheet, with the name changed to this one's. Everything else stays, so exactly one thing changes.

Each version runs the same number of times, with the settings the living character uses.

## When two goals are the same

Two goals match if they aim at the same thing for the same kind of reason.

- The same thing: what would be there, or have happened, when both are reached is the same. Amounts, places and wording do not matter.
- The same kind of reason: both come from liking or disliking something, or both from a need, or both from something that happened, or both from its nature or towards somebody.
- If only one of the two holds, they do not match.

A model that is not told which version wrote a goal compares each replayed goal with the goal the character really chose. A person checks 30 of its judgements by hand.

## The numbers

For each version: the share of replays that match the goal really chosen. The effect is the share for *own* minus the share for the other version. The uncertainty is a 95% interval from drawing the decisions, and the replays within them, again 5,000 times with replacement.

- **Clear**: the whole interval is above 0.
- **Unclear**: it holds 0. That is reported as unclear, not as no effect.

If *own* itself seldom matches the real choice (under 0.2), the test says little about that decision, and the report says so.
