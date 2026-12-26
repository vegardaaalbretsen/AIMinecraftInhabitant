# Prompt 03a: Memory and first impressions

## Goal

The character remembers its life truthfully, and it has likes and dislikes before it has reasons.

## Read first

- `docs/PLAN.md`: "Memory and learning", "Where its first tastes come from", "What makes a goal its own"

## Build

1. **Separate memories** for events, episodes, places, people, skills and itself, as in the plan's table. Coordinates, counts and promises are stored exactly and never only inside a summary. Each fact notes whether it was seen, told or guessed, and when it was last confirmed.
2. **Recall.** Rank episodes by how recent, important and relevant they are, and by how near the place is. Places and people are looked up exactly.
3. **First impressions.** When it meets something new, it feels a small random pull towards it or away from it. The pull is decided by the character's birth seed and the thing itself, so two copies of the same character feel the same. Its temperament colours the pull. Most pulls are faint. Save it before anything can use it.
4. **Tastes.** After the first impression, a taste changes only when logged events support the change. The model may propose a change and must name the events. Code checks them and makes the change.
5. **Reflection.** From dusk on, a large model reads the day, writes a diary entry in the character's voice, and notes a few insights. Each insight names the events behind it. Reject any that does not, or whose events do not exist. This runs in the background and never stops the body.
6. **Chapters.** Every seven Minecraft days, merge the diary into one short chapter that points back to its entries.
7. **The Self page.** One page on who it is, what it likes and what it wants, kept with all earlier versions.

## Done when

- [ ] I asked 30 questions about events more than five Minecraft days old. It answered correctly or said it does not remember, and it invented nothing. Check every answer against the log, not with a model.
- [ ] The same birth seed gives the same first impressions, and a different one gives different ones.
- [ ] A taste change without supporting events was rejected in a test.
- [ ] After a restart, nothing was lost.
- [ ] I read a week of its diary and found no event that did not happen.

## Not in this phase

Using tastes to choose goals. That is prompt 03b.

## Watch out for

If the list of things it can have an impression of is written by hand, the project's own taste sneaks in. Take the list from the game's data: all animals, blocks, items, landscapes and kinds of weather.
