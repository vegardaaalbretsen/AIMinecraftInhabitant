# Prompt 03c: Replay tests

## Goal

Find out whether the character's tastes and temperament really cause its choices, or only decorate them.

## Read first

- `docs/PLAN.md`: "Proving the personality is real", "Appendix: settings and formula"

## Build

1. **The replay tool.** It takes saved Director decisions, runs each one again many times, and changes exactly one thing.
2. **The taste test.** The same situation with a taste in memory, and with it removed everywhere it appears.
3. **The sheet swap.** The same situation with the character's own sheet, and with the other character's.
4. **Matching goals.** Two goals match if they aim at the same thing for the same kind of reason. A model that cannot see which version wrote a goal does the matching. Give me 30 of its judgements to check by hand, and report how often we agree.
5. **The report.** For each test: how often the choice changed, how large the effect is, and how uncertain that number is. Say plainly if the result is unclear.

It runs at the lowest priority in the model queue, can be stopped and continued, and never touches a living character's data.

## First run

Start with five decisions, not thirty. Tell me the number of calls and the expected time from your own measurements. Go on to the full test only after I agree.

## Done when

- [ ] The small run shows a clear effect for tastes and for the sheet.
- [ ] If it does not, you have explained why, changed the Director's input, and run it again.
- [ ] The matching rule was written down before anyone looked at results.

## Not in this phase

Proof for the final lives. The full test runs again after prompt 06, on their real decisions.
