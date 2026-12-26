# Start here

This folder is a complete starting point for Claude Code. It holds the plan, the rules and 13 prompts, one per step. Claude Code reads `CLAUDE.md` by itself every time it starts in this folder.

## Set up, once

1. Put this folder on the computer that will run the Minecraft server and the bot. It needs NTNU's network or VPN.
2. Copy `.env.example` to `.env` and paste your IDUN key into it. Never paste the key into a chat.
3. Copy `characters/TEMPLATE.md` to `characters/A.md` and fill it in. You need it from prompt 01.
4. Install [Claude Code](https://code.claude.com/docs/en/overview), open a terminal in this folder, and type `claude`.

The names `.env.example` and `.claude` start with a dot, so your file manager may hide them.

## For each step

1. Type `/phase 00`, then `/phase 01`, `/phase 02a` and so on.
2. Claude Code writes a short plan first. Read it, answer its questions, and approve it.
3. Let it build. Do the parts that only you can do when it asks.
4. Go through the "Done when" list and ask for the evidence. Join the game and look yourself.
5. Type `/clear` before the next step. Nothing is lost, because the progress is saved in `docs/PROGRESS.md`.

If `/phase` does not appear, type this instead: *Read prompts/00-prove-the-pieces.md and carry it out.*

## The order

| Prompt | What you get |
| --- | --- |
| 00 | Server, bot, log and model queue work, and everything is measured |
| 01 | A simple character lives for a day by itself |
| 02a | It can name, display, write, lead and look after animals |
| 02b | It can build in a style |
| 02c | It finds things fairly and dies less often |
| 03a | It remembers truthfully and has likes and dislikes |
| 03b | It wants things of its own |
| 03c | You know whether its personality is real |
| 04 | You can talk to it |
| 05 | Three days of trial life |
| 06 | The final week |
| 07 | The demo is ready |
| 08 | It learns new skills, after the demo |

02a and 02b do not depend on each other, so two people can work on them at the same time in separate branches.

## Useful things to say

- "Show me the evidence for each point."
- "What did you not test?"
- "You are changing something the plan decided. Explain why first."
- "Stop. Update docs/PROGRESS.md so we can continue tomorrow."

## Two things to keep in mind

- **Read what it produces in prompt 03b yourself.** No test can tell you whether a goal sounds like a person.
- **Never add example goals to help it.** If the character is dull, its tastes and memories are too thin. Examples only make it copy you.
