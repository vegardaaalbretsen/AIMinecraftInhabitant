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
| 26 Dec 2026 | Phase 01 runs Halvor's sheet (`characters/A.md`) in a throwaway world `dev`, as the bot `HalvorDev` | The real Halvor's first world and first day stay untouched until his real life begins. The human approved |
| 26 Dec 2026 | The mind runs inside the supervisor process; the body stays a child process | The mind outlives any one body, so a body crash does not lose the goal or the action history |
| 26 Dec 2026 | Fair play is enforced in one place: `bot.findBlocks` only matches blocks the bot can see or has seen | Every Mindcraft block search goes through it, so no skill can find ore through a wall |
| 26 Dec 2026 | `self_preservation` stays a reflex, including digging in and walling itself in. Each time it acts is logged as `reflex_started` and `reflex_finished`, so the Planner sees it and can choose to dig out | It keeps the bot alive. Whether walling in is a choice that belongs to the Planner is decided in 02c, with the death numbers from phase 01 |
| 26 Dec 2026 | A project's finish test is one of four checks the game can show: `has_item`, `at_place`, `block_near`, `slept` | Success comes from the game state (rule 5). The kinds name what can be checked, never what to want |
| 26 Dec 2026 | Safe mode follows fixed rules without a model: eat when hungry, go home, sleep at night at home, look around now and then | Prompt 01 asks for it. Its actions are logged as caused by `safe_mode_entered`, not by a goal |
| 26 Dec 2026 | Creeper damage is off | One creeper could ruin a week of building |
| 26 Dec 2026 | Nights are not skipped, and the character is free to stay up | It stays active for most of its life |
| 26 Dec 2026 | The server accepts connections only from its own computer | Names are not checked in offline mode |
| 26 Dec 2026 | A and A′ share first impressions | They are the same character at birth |
| 26 Dec 2026 | Two goals match only if both the aim and the kind of reason match | The reason makes a goal personal |
| 26 Dec 2026 | No fixed death limit in phase 2 | A low limit could block the project; compare with phase 1 instead |
| 26 Dec 2026 | Learning new skills waits until after the demo | The gain is small |
| 26 Dec 2026 | The human may not veto a goal | Otherwise the audience sees the human's taste |
| 26 Dec 2026 | Toto (`characters/B.md`, life `toto`) joins Halvor in the `dev` world. A life with `"world": "dev"` uses that life's server and keeps its own data, mind and window (8091); `npm run server`/`stop` for a guest never start or stop the host's server | The human asked for a second character in their world. Each life still has its own model queue, so two lives may make up to 20 parallel calls in theory; in practice each mind makes at most 2 at a time. Phase 06 should move to one shared queue if more lives are added |
| 26 Dec 2026 | Toto's sheet gains a trait: uneasy in tight, dark places, happiest under open sky | The human wanted him to live above ground. A temperament makes that likely without writing a goal (rule 1). Changed after his test life in `dev` began; his real life will start with it |
| 26 Dec 2026 | Mob griefing is on. Creepers break no blocks through our own plugin, `server/plugin` (`InhabitantRules`, about 20 lines), built with the JDK against the Paper API the server already has | With mob griefing off, sheep cannot eat grass, so wool never grows back. The human wants mob griefing. Paper and the game rules have no setting for creepers alone. Nothing was downloaded. Creepers still hurt players; mobs may now pick up items and villagers farm |
| 26 Dec 2026 | Name tags are crafted from string, an iron nugget and paper on a diagonal (`server/datapack`), giving one. The body learns the same recipe from the same file | Name tags cannot be crafted in 1.21.11. The human approved the recipe. Cheap, but it needs smelted iron and paper |
| 26 Dec 2026 | Phase 02a skills are tested in a throwaway world `skills` (port 25569) with bot `Tester` and a second plain bot `Visitor`, by `npm run test:skills`. The harness sets each corner up with admin commands (fill, setblock, summon, give, xp, tp, kill); the skills never use one | Ten tries per skill need the same start every time. Commands are test equipment, like the clock test's; the character never gets them |
| 26 Dec 2026 | A skill that was stopped, cut off or timed out counts as finished when the game shows it done | Rule 5: the game decides. A stop that came a moment after the frame got its item was reported as `stopped` |
| 26 Dec 2026 | Noticing a loss lives in the mind (`mind/possessions.js`), fed by what the body saw: chests it opened, frames and named animals in sight. Everything it has seen is remembered, not only what it owns | The mind holds memory (rule 10). What counts as its own, and what a loss means, is the Director's to judge, not code's (rules 1, 4) |
| 27 Dec 2026 | The builder keeps no progress file. Building again compiles the same design at the same place, skips what is already right and does the rest | The design and its place are in the log already. Comparing with the world survives a kill, a crash or a stop the same way (the tower was finished after its process was killed) |
| 27 Dec 2026 | The build critic is advisory. The builder repairs only what the block check finds; when a repair run finds nothing, the critique is logged and the building accepted | The camera draws stairs unreliably and the critic counts what a picture cannot show. Repair rounds on its word alone changed nothing |
| 27 Dec 2026 | Test designs for the builder live in `tools/designs/` and are given to the test bot with /give for materials | The human approved /give in tests. Gathering materials for three houses would test mining, not building |
| 27 Dec 2026 | A control board (`tools/board/`) starts servers and lives as separate processes that outlive it, and stops them only with the clean stop. It cannot send anything to a mind. Its own logs are in `data/_board/` | The human wants buttons instead of commands. A life must survive the board closing (rule 11), and only the human's click starts one |
| 27 Dec 2026 | No fresh 24-hour run on the old code before 02c. The "before" number is what the log held when 02c began: 4 deaths in about 5.1 hours in the game (Halvor 3, Toto 1), about 19 per real day | The human's choice. Four deaths is a small number, so the comparison is rough |
| 27 Dec 2026 | When danger or hurt comes during an action, the Planner is asked at once while the action goes on, at most every 8 s. The same answer carries on (`action_kept`); another one replaces the action | The deaths show danger logged and the Planner not asked. The Planner answers in about 2 s; standing still for that would be worse. Only the Planner chooses (rule 3) |
| 27 Dec 2026 | Walling itself in stays a reflex. The Planner is told it is closed in and decides when to come out | It keeps it alive; the choice to leave is the Planner's |
| 27 Dec 2026 | Night, distance home, places it died and what it dropped are told as facts. Nothing sends it home or back to its things | Rules 1, 3 and 4 |
| 27 Dec 2026 | The Planner is told at what heights every ore lies (from the game's own world generation data), in alphabetical order. The Director is not | The human asked for this knowledge. It is how to do something, not what to want: a list of ores in the Director's prompt could steer its goals |
| 27 Dec 2026 | Mining is tested in a throwaway world `mining` (port 25570, 1 GB) with bot `Digger` | It fits beside `dev` on this laptop |
| 27 Dec 2026 | 03a is built in its own working copy (`.claude/worktrees/phase_03a`), the main folder stays on `main` | Halvor and Toto run from the main folder for 24 hours; a restart there must not pick up half-finished code |
| 27 Dec 2026 | Memory lives in extra tables of the same `life.db`; the log's tables and its schema version stay as they are | The old code can still open the file. Every memory points at its events |
| 27 Dec 2026 | A first impression comes from birth seed and thing only. Temperament may scale how strongly and how warmly it feels about anything, never about one thing | Nobody, and no model, picks what it likes |
| 27 Dec 2026 | Each line of the diary, each insight and each answer names its events, and code checks ids, numbers and creatures against them | A model checking a model would let the same mistakes through |
| 27 Dec 2026 | The night shift uses `GLM-5.3-NVFP4` with `reasoning_effort: low` | Without it each call took 3 to 7 minutes, and one ran out of tokens before it wrote a word |
| 27 Dec 2026 | The Director thinks with `reasoning_effort: low` | The same real question took 4 s instead of 94 s, and the one answer compared was as much in character. They stood still waiting for it about a quarter of the time |
| 27 Dec 2026 | A second look from the same place at the same things is blocked, and there is a `wait` skill | Halvor looked around 76 times at a tree without a trunk: looking always succeeds, and it was also the only way to wait |
| 27 Dec 2026 | After five minutes without anything new carried, reached or made, the Director is woken with the facts | The code tells, the Director decides. It never gives a project up by itself |
| 27 Dec 2026 | An action chosen while a reflex took the body is dropped, and the Planner looks again afterwards | It was about a moment that had passed; 8 of the 9 such choices since 02c were to flee, while already fleeing |
| 27 Dec 2026 | Longer escapes, digging in at night and paths round creepers are not merged (branch `escape_try`) | Side by side on the same platform (`tools/escape-test.js`) both versions died in 1 of 12 rounds, and the new one lost more health |
| 27 Dec 2026 | A plan stands between the goal and the project: goal -> plan -> project (one part of it) -> step -> action. The Director writes it, code ticks off its parts against the game and goes on to the next in the Director's order. It outlives deaths and restarts | The human saw a house that was not one block high. A project was "small enough for one Minecraft day" and no test could show more than one block, so "a roof" was finished with one dirt block |
| 27 Dec 2026 | A design belongs to the Director's plan, is measured on its site before the plan is settled, and counts as built only when every block stands. The Planner says only when to build | The Planner wrote designs from memory and failed 25 times. The count (what it takes, what is owned, what is in the way) is what a builder finds by pacing out the site. How a design is written is told only to who has begun one, so it suggests nothing |
| 27 Dec 2026 | What it put in chests counts as owned, as it last saw it; a chest that is gone counts for nothing | The human's example: 300 cobblestone in a chest, then off for wood |
| 27 Dec 2026 | `build` begins with part of the materials and goes on later; `quarry` gets stone from inside the ground | Placed blocks survive a death, carried ones do not. 101 cobblestone took about 100 s, against about 8 min with `collect`, which also led into lava |
| 27 Dec 2026 | The Director keeps `reasoning_effort: low` for plans too | `medium` took 5 to 7 minutes on two real situations, and one never ended; `low` took 10 to 150 s with sound plans |
| 27 Dec 2026 | A decision has two halves, asked apart: first what it wants, told only who it is, how it feels, what it remembers and what is around it; then the plan. | Asked together, 14 of 20 choices in ten invented situations were a small house. The prompt spoke at length of how to describe a building. Asked apart, 2 of 20 were. It weighs three to five wants before it chooses, and they are logged |
| 27 Dec 2026 | Needs and mood are worked out from the log by code each time, and how strongly a character feels each comes from its sheet (`characters/<id>.temper.json`, written once by `tools/temper.js`) | Nothing about them can be lost, and no model decides how it feels |
| 27 Dec 2026 | Several goals are open at once, each with its own plan, which is kept while another goal is worked on. A goal counts as finished only when every part of its plan is | Success comes from the game, not from a model's opinion |

## Open

Ask the human when a phase needs one of these. Do not choose silently.

| Question | Needed for | Default |
| --- | --- | --- |
| When is the demo? | 05 | None |
| What temperament does each character start with? | 01 | None. Copy `characters/TEMPLATE.md` |
| What does death mean to it? | 01 | It respawns, remembers it and avoids the place for a while |

## A life that adds up (27 December 2026)

The human saw nothing continuous in the lives and proposed a home. The logs agreed: 14 and 8 deaths in 37 days, no bed ever, 123 of 517 and 41 of 321 dropped things recovered, and goals about dropped things in place of the goals held longest.

"Make a home" is not written anywhere (rule 1). Instead the character is told facts it could know:

- **Places of its own** (`mind/own.js`): where it has put things that stay, what is there, and what it left in chests, read from the log.
- **What a death would cost:** what it would drop, where it would wake, and what came of going back before.
- **Goals:** what is done only for the sake of an open goal goes into that goal's plan. The same want in other words is the same goal (code compares the words). Each goal says since when it has not been worked on.
- **The Planner gets four memories** that fit the part being worked on and the place.

## Less standing still, useful nights (27 December 2026)

The human approved both after the gap analysis (`PROGRESS.md`).

- **The Planner may list up to 3 actions to follow** the one it chooses. They are its own choices, logged with `follows`. The list is dropped when an action does not finish, when anything is felt (damage, danger), when a reflex runs, when night or day begins, when the project changes, or when the Director is urgently needed. Safe mode and the repeat check still apply to each.
- **The fixed pause between actions is 0.2 s, not 2 s.** One look at the world is taken after an action and used for the next choice, not two.
- **A look at the world takes 40 to 215 ms, not a second** (`body/inhabitant/scan.js`). The body could not react during it. What may be known is still decided in `known.js`.
- **Working while closed in is told as a fact, not as advice to do it** (rules 1 and 4). It was not true until `body/inhabitant/inside.js`: to cook, the character dug its way out at night. A table or furnace now goes into the wall and is taken back, and `quarry` starts downward from inside.
- **Nightfall wakes the Director once a night**, as a new day does, with only how long it stays dark. It is also started while the character sits still (`shelter`, `wait`); before, it had to wait until the action was over, up to 13 minutes. A new project then asks the Planner whether to go on sitting.

## Reasons, not "night means shelter" (27 December 2026)

The human saw both shut in by late afternoon, one of them in a cave, the other with a pickaxe and nothing to do. Asking real situations again showed why, one cause at a time:

- **What they were told was wrong or misleading.** "Dark in about 10 minutes" on a morning was read as evening; now the part of the day and the light left are told. Caves were said to be dangerous at night; they are at any hour. That health does not come back below 18 food is now told where health is told.
- **Facts alone did not help at night:** the only options seen were waiting and going outside. The Planner now writes down three options, with gain and risk, before it chooses, and a closed cell says what can be done in it.
- **The plan held nothing for the night.** With each plan the Director now chooses `meanwhile`: a second piece of work that needs no daylight, with a finish test the game can show. What it is, is its own choice; the code and the prompts name none. As free text without a test it came back as "sorts his pockets" or "rests".
- **`shelter` no longer waits until light.** One action that ate the whole night was too easy to choose. It closes in, and the Planner is asked again. `wait` cannot be listed to follow, so each minute of waiting is chosen anew.
- **They are told how long they sat still** in the last two days, when that is much.

`collect` for logs now fells whole trees (`body/inhabitant/tree.js`), following the trunk as a vein of ore is followed. Before, it took the foot and the top, because the leaves hid the rest: 86 of 136 and 65 of 118 logs asked for.
- **More work when the night work is done.** The Director is asked again, once for each piece of work, when its finish test holds and the night still lasts. On night 43 Halvor worked 48 s and waited 6 minutes. He was told he digs 25 blocks a minute; measured, it is about 70.
- **Running from a creeper goes 20 blocks, not 12** (`combat.js`). It follows from 16, so it caught up each time, and the reflex cut Toto off 14 times in two minutes before he could close himself in. `tools/creeper-test.js`: closed in 7 of 7 times, mostly on the first or second try.

## Beds that work, and the five weaknesses (28 Dec 2026)

- **Nobody had ever been able to sleep.** `near(bot, '*_bed')` treated `*` as a wildcard only at the end of a name, so every try was refused with "a bed it has seen nearby"; Toto tried more than 50 times beside his bed. A sleeper also could not be got up: Mineflayer's `bot.wake()` sends an action number that means something else in 1.21.11. Both fixed, tested in the game with `tools/bed-test.js`.
- **`defend`** counts every hostile creature it has noticed within 16 blocks, not only those in plain sight within 9, and stops at 5 health.
- **Facts, not advice:** what armour takes off a blow, what food does, what a bed does, what it wears and how much food it carries are told to the Director and the Planner. Whether it wants any of it is its own choice.
- **`store` with item "all"** puts everything away in one action, except what is named in `keep`.
- **Where it saw animals and where it searched in vain** is kept (`mind/sightings.js`, event `creature_seen`) and told. Only what it saw itself (rule 7).
- **Waiting while the work for the night is not done** is sent back once in three minutes with that work named. The Director chose the work, so this holds the Planner to it; choosing to wait a second time is accepted.
- **Night ends at 24000 in what it is told,** not 23500, and nothing follows a wait by itself in the dark: Halvor opened his cell half a minute before sunrise and met a zombie.
- **Closed in, it may quarry down to 4 health** (9 elsewhere).

## In `dev` the night is skipped when everyone sleeps (28 Dec 2026)

The plan says beds never skip the night (percentage 101). Now that they sleep, that meant lying still for 9 minutes of every 20. The human chose to turn skipping on for Halvor and Toto's world: `players_sleeping_percentage` 100 in `lives.dev.gamerules`; every other world keeps 101. It takes everybody online, so one who stays up, or a visitor, keeps the night long. Days pass faster in real time, so the numbers in the plan per real day (diary entries, days) go up for this world.

## A home is whole or it is not finished, and sitting still gets dull (28 Dec 2026)

The human visited: both sat in holes waiting for day and never minded, Halvor slept between scraps of earth with no roof, and Toto's bed and furnace stood outside his walls. Compared with the night before (5 deaths and 33 minutes of waiting in about an hour), the three hours since 08:22 gave 8 deaths and 69 minutes of waiting. Better, still too much. Why, from the logs and the world:

- **The only pickaxe wore out while digging** (six times in three hours), and nothing told them how worn it was. Under ground with bare hands there was nothing to do but wait. Now perception says how many blocks each tool is still good for, how long tools last is among the facts, and a closed cell says when it holds what a new tool takes.
- **Boredom** is a feeling like the others (`mind/feelings.js`): it rises with minutes of waiting, sooner the more curious the character is, fades in real time, and lowers the mood. Past 0.6 the Director is told once, and a further wait is sent back once in two minutes, asking for anything else, of use or not. Choosing to wait again is accepted. It never applies below 10 health. This names no activity (rule 1).
- **Nobody knew what state its home was in.** `body/inhabitant/room.js` looks at what stands round the bed: roof, open sides, walls, door, and what stands in it and outside. It is kept as `home_seen` when it changes, told to the Director, and felt as the need `home`.
- **Complete and solid is part of what a building is** (the human's definition). The finish test `closed_room` holds only for a roof, walls without a gap and a door round its bed, and names what is missing. A design of kind `building` without a roof or a door is not finished and comes back as a question; walls alone are kind `wall`. A room under ground must lie deeper than it is high: Halvor's was two deep and three high, so the sky was its roof. Whether to want a home is still the character's own choice.
- **The builder smashed whatever stood in the rooms of a design**, so no walls could go up round a bed or a chest. Furniture inside now stays; where a wall would break some, the Director is told before the plan is settled. Seen in the game with `tools/home-test.js`: 169 blocks round a bed, a full chest and a furnace in 103 s.
- Crafted armour goes straight onto the body and was reported as a failed craft, so they made it twice. Fixed, and what it wears counts as had.

## They are told where it is light (28 Dec 2026)

The human saw Toto close himself into a two-block cell in a lit cave. It was his own choice (24 of 24 such cells since the morning were chosen, not reflexes), but made on what we told him: that night and caves are dangerous, and never that a torch keeps creatures from coming out. He wore full copper, had 20 health, nothing hostile in sight, and turned down the trees 9 blocks away that he needed for a tool. Perception now counts the places to stand within 10 blocks that are dark enough for creatures to come out (`body/inhabitant/light.js`, only blocks it has seen), the facts say that none come out where it is lit, and the line that "what came out in the dark is still about" is said only in the last minute before light. No rule against closing itself in.

No path or pit goes through its own bed, furnace or table any more: Halvor broke his own bed on the way to his chest.

## Talking (28 December 2026)

The human settled two things: the characters speak **English**, and they talk both with people and **with each other**.

| Decision | Why |
| --- | --- |
| A small request gets one answer, from the Planner, and the Talker says nothing before it. A large one is acknowledged, and the Director answers | Tried with both characters: the Talker's "I heard you" already said yes or no, and then the real answer came on top of it |
| Counts (deaths, nights slept, goals reached) are worked out by code and told to the Talker | Halvor said he had died 18 times. The log says 29; he had read the old number in one of his own goals |
| Every number and creature in a line has to be in what the Talker was told, and a line about the past has to name its events. A line that fails is sent back, at most twice | The same rule as for the diary |
| A promise says what the game has to show for it to be kept: given, led, followed, waited, or the goal reached. Trust is added up from logged events each time | Rule 5. It can always say why it trusts somebody or not |
| The stop word is obeyed by code, at once and for two minutes or until "go on". It has to be the whole line. The characters cannot stop each other | It must work also when the models do not |
| Two characters answer each other at most 4 times in 15 minutes, (8 minutes since 12:40), and may say something to one another in the open chat at dawn and at dusk, near or far | They would go on for ever, and they live 900 blocks apart. The human wanted them to talk in the chat, so that they can agree on when to sleep |
| An event from the body is logged before the mind hears of it | It was the other way round, so a reaction pointed at the event before the one that caused it |
| A line in the chat is heard from any distance when it holds the character's name, or comes from the other character. Everything else only within 32 blocks | The plan said only close by. The human asked for talk between the two over the chat, and a player sees all of it |
| A suggestion ("let's sleep") counts as a request, and the Talker may not announce what has not been decided | Toto said "Deal! Heading straight to the black bed" and went to dig cobblestone: the Planner had never heard of it |
| They are told that the night ends when everybody sleeps, and the Planner reads what was said in the last minutes. Neither is told to sleep | They cannot agree on something they do not know. What they do about it is their own choice |

## Knowing what is possible (28 December 2026)

The human saw them quarry once at night and then stop, and said it is about giving them possibilities. The log: inside the hall Toto had dug and closed he was told only "it is dark all round, creatures can come out", so his choices were more of the same, waiting or hiding.

| Decision | Why |
| --- | --- |
| They are told when the space they stand in is closed on every side, what they could craft and smelt with what they carry, and which ore they have seen and left | Facts a player sees at a glance. None is suggested |
| The Planner lists four or five unlike possibilities instead of three | Three were always quarry, wait, shelter |
| Torch light is worked out by the body (`light.js`) | The server leaves it to each player's own game, so a torch they had put down gave no light in their eyes until the place was loaded anew |
| `build` stops where a pickaxe is needed and none is carried, and the mind is told: which rock stands in the way of a design, which tools it carries, and in so many words when none breaks rock | Toto broke his pickaxe, thought he still had one, and his body cleared the site by hand with 199 cobblestone and 5 sticks in his pockets. The body does not begin on something senseless; it hands the decision back |
| A design's measurement says which ground it covers and which of its owner's things stand outside, before it is begun and after it is built; the prompt says which way a design runs from its corner | Toto took x 1099 to 1105 for his room round the bed at 1101; facing north it ran the other way, to 1093. He was told both "all 135 blocks stand" and "the bed is in no closed room", and looked for gaps that were not there |
| The Planner is told what a blow of each creature in sight takes, how many more would kill it, how often one has killed it and how its own fights ended, counted from its own log (`mind/blows.js`) | Toto chose to fight at 16 health without armour and was at 2 within seconds. Skeletons had killed him five times; he was never told |
| `defend` takes `leave_at`, the health at which it breaks off, 10 when not given; breaking off now means getting away | It always fought on until under 5 health, where one blow can kill, and then stood still. In `fight-test` (5 rounds early, 3 late) breaking off early left it with somewhat more health but did not save it every time: it is shot while it runs. Too few rounds to be sure |
| Pointing out that something of theirs is wrong counts as a request, and a line that announces something they are not doing is not said | Toto said "Moving it now" about his bed. The Talker had said it; the part that decides never heard of it |
| What the days have taught them is brought back when a goal, a plan or an action is chosen: a few lessons by meaning, a few by the moment (creatures in sight, low health, much carried) | They had written 389 lessons in the evenings, and only the memory page showed them. Halvor had learned "Banking works"; Toto "going out hurt, with low health, ends in death" the day before he did it again |
| They are told what a death would leave them: what lies in the chests they filled themselves, what kind of thing is missing there, and a chest by the bed they have never opened | The human suggested that they learn to use a chest as a backup. Toto had put nothing in a chest in 65 days (he had tried; see below). It is told as a fact, not as advice: Halvor has also learned that tools left in the chest were missed |
| The body remembers every block it puts down itself, and never forgets chests, beds, furnaces and tables | Toto tried seven times to store something. Six times he heard that no chest was near: he had set it into a wall and had not "seen" it since; the seventh time dirt lay on the lid. He took a wrong lesson from it (day 59: a chest stores only once it has been seen up close) |

## The Strategist (28 December 2026)

The plan had three layers. The human saw that the Director sits too close to the body, and that the characters need to think bigger. Agreed: a fourth layer between the Director and the Planner.

| Decision | Why |
| --- | --- |
| Four questions, one owner each: what do I want (Director), how do I get there (Strategist), what do I do now (Planner), how do I survive this second (reflexes). Rule 3 in `CLAUDE.md` says so now | The Director chose the goal and wrote the plan in one go, and then nobody looked at the plan until something went wrong |
| The Strategist writes every plan, and looks ahead every 4 minutes while the body works. Nobody waits for it | Halvor's plan counted on 24 copper ingots he had lost; it was noticed only when the crafting failed |
| It keeps a road: 2 to 7 large stages over some fifty days or more, each with what it opens up and a test the game answers. The Director, the plan and the Planner read it | After 60 days nearly every goal was a matter of days, and little had been built up that lasts |
| When the plan does not hold, it makes a new one itself. The goal stays the Director's | One owner per decision |
| It may name something larger that comes within reach. The Director is told, and is free to pass it by | Bigger wants have to come from its own life, not from us (rules 1 and 2) |
| It thinks out beforehand what may happen and what is best then. The Planner reads that | It is advice, not a script: the Planner still chooses |

Tried on both real lives before it went live (about 21 s a call): it noticed by itself that Toto's bed stands outside his finished hut while the plan had him sleep there. Not measured yet: whether they stand still less, or get further.

### Next moves ready in advance (28 December 2026)

Measured since 11:00 UTC: a move that was thought out before began 0.4 s after the last one, one that had to be asked for 11 s or more. Half of the standing still came after actions that had worked.

| Decision | Why |
| --- | --- |
| While an action runs and nothing is listed to follow it, the Planner already chooses what comes after, on the supposition that the action works out; again every 90 s | The hands are busy for minutes, and the mind did nothing meanwhile |
| Each choice names one action for when it does not work out (`if_not`), or null | About 100 choices were refused, for 30 different small reasons. No rule catches those, but it can foresee them |
| All of that is dropped at danger, hurt, a reflex, a stop word, a death, a new project, a promise that is due, nightfall or daybreak, an end nobody could foresee, and after a wait in the dark | It was thought out for a moment that has passed |
| The Planner thinks with low effort | Six recorded situations: median 6.3 s against 11.4 s, with the same or an equally sensible choice. Six is few |

Measured in the game over eight minutes after it went live: standing still fell from 68 % to 16 % (Toto) and from 46 % to 21 % (Halvor). Choices took about 4 s, against 13 to 19 s just before. Eight minutes is short.

### Buildings that are used (28 December 2026)

The human saw small houses without a bed in them, and Toto tearing down half of a finished one. The logs say why: the design had no words for what stands inside, so a building counted as built while it was an empty shell. Of the three huts they had finished above ground, none was ever slept in. Toto then drew his finished hut again with the front the other way round, and was told only that "94 blocks stand in its way", never that they were his own.

| Decision | Why |
| --- | --- |
| A design can say what stands inside and where. `build` puts it in, and the survey tells what is missing. A new design that does not say it is asked about once more | A bed inside was not something a design could express |
| They are told what they have built so far and what came of it: when it was finished, how often they slept in it | Building was never compared with using |
| When a design would tear down something they built themselves, that is said, with which building and how many blocks | A fact, not a rule: they may still do it |
| A bed, chest or furnace they take down is picked up; if that fails, they are told it lies on the ground | Toto broke his bed, walked off and could not place it again |
| Speaking of sleep as part of a goal or of later is no announcement of going to bed | Toto was asked twice for his long-term goal, answered, and the check on the Talker silenced him |
| The Talker is told the road the Strategist sees | It knew only the present goal and the next ones |

The human asked whether the mind needs an orchestrator above the parts. Proposed: no extra model. `mind/mind.js` already does that work: it holds the one shared state, wakes each part and hands it what it needs. A model on top would add a call to every step and a second owner to every decision. What failed here was that one part was not handed something another part knew.

Have their goals become larger? Not yet. Since the Strategist began, the only new goal was a meal; the roads are larger (40 to 45 days), the goals are not. The Director is now told that when what it wants most is a piece of something larger, the larger thing can be the goal.

### The dream of a life, and three instincts (28 December 2026)

The human proposed an overall goal, basic instincts, richer characters and a fresh start. Agreed, on the condition that they choose the overall goal themselves (rule 1).

| Decision | Why |
| --- | --- |
| A dream above the goals (`mind/dream.js`): what the life is about, a matter of a hundred days or more, with a test the game answers. The Director owns it; no example is given anywhere | The largest thing they could choose was a goal, and "finish the hut" was one. The road only made a longer way to it |
| It is asked for after two days of life, and thought about again only after something large (a death, own work lost, a long goal reached, a chapter ended), at most every four days. Giving it up takes a reason, which is logged | A dream needs something to grow from, and one that changes with every bad day is none |
| Every goal says what it does for the dream, or why something else comes first (`serves`). It may always want something else | A link is asked for, not obedience |
| The road leads to the dream. The plan, the Planner and the Talker read it, and the board shows it | What one part knows, the others have to know |
| Comfort, attachment and fear (`mind/instincts.js`), worked out by code from the game and the log: what it is like to be where it is; how far it is from where it has slept and built; whether it stands near a place where it died, or sees what killed it | They read hunger and danger as numbers, and felt nothing about a bare hole or about tearing down their own building |
| A night in its own room lifts the mood, a night in a hole lowers it, and so does tearing down its own work | Feelings, never rules |
| Richer sheets `A` and `B`, a page each: all the human wrote is kept; added are values, shame, envy, safety, setbacks and how they are with others. The added parts were written by Claude at the human's request and are for the human to correct | The old sheets said how they talk, hardly what they care about |
| The human renamed Halvor to Vegard, and wants him and Frida to be fond of each other, work together and live close by. It stands in both sheets as who they are to each other | It is the human's own choice for these two, and the one thing about their lives that is given beforehand. What they build, where, and what they dream of stays theirs |
| A temperament can bind somebody to a person (`bound_to`: Vegard to Frida 1.6, Frida to Vegard 1.2). Missing them grows with time and distance, and being together lifts the mood. It is a feeling the Director weighs, never an order | The human asked that Vegard be attached to both his place and Frida |
| Everyone is told who is in the world now, from the player list any player can call up, and nobody writes first to one who is not there | Vegard asked Toto, who had never been started in this world, whether he was going to bed |
| `dig_way` digs one stretch of any direction, slope, length, width and height; `quarry` and `prospect` stay as ready-made shapes, and are told as such | Everybody dug the same hole, because the only ways to dig in bulk had one shape each, written by us |
| Where somebody else is, is known only from seeing them or from what they said. A line in the chat no longer tells how far off its speaker is, and whoever misses somebody may write and ask | The human asked for it: they have to ask each other |
| The first dream comes after one day of life, not two, and the board says when there is none yet | The human looked for the dreams and found nothing, not even that there were none |
| Every hole it digs is remembered (`dug_out`: where, how large, where it began, how many blocks), and so is every place of somebody else it sees (`others_place_seen`: what stands there, who was there, whether the bed stands in a room), and where it last met whom. `mind/places.js` tells it to every part of the mind | A quarry of 300 blocks left nothing in memory, nor did a visit. The human: they need to memorise the world as they have seen it |
| Asking for help is an action (`ask`): the Planner chooses it, the Talker says it, and whoever is asked weighs it as any request and may say no. What was asked and answered is remembered | The human asked for it. Until now they could answer a request but never make one |
| With more than two in the world every line begins with the name of whom it is for (added when the Talker leaves it out), and a line said to somebody else, or by one who lives here to nobody by name, is not answered. Transcripts show to whom each line was said | Vegard spoke to Toto and Frida answered; the chatter used up their lines, and a real request went unanswered |
| `craft` counts pieces, not recipes, and `drop` throws things away | 120 slabs became 384, filled Frida's pockets, and she had no way to be rid of them |
| A tree is no ground: the survey says when a floor would hang above the ground or lie deep in it, with what it would take at ground level, and asks once whether that is meant. A foundation goes down past leaves and trunks, which are cleared | Frida was born on a treetop, took that for the ground, and filled up 147 stones over a tree. Whoever wants to live on pillars still can |
| A building can have any outline (`drawn`) and any blocks by hand (`details`, up to 4000: inner walls, porches, higher parts, stairs, holes), and before it is drawn the character says how it wishes it to be (`wish`). The 5 by 5 example is gone from the prompt | Nearly every home was a 5 by 5 box: that was the size in our example, and the language had no words for more |
| Without an axe or a shovel it is told how much slower its hands are, and after each job how many seconds that cost (`effort.js`). Nothing makes a tool for it | They hit wood and dirt by hand: they had been told only of rock, and had made one shovel between the three of them |
| A character can have know-how beside its nature (`characters/<id>.knows.md`), told when it plans, acts and talks. It says how things are done, never what to want; the guard on goals reads it too. Only Frida has one | Her sheet called her knowledgeable, and nothing gave her any knowledge |
| Drawing is its own piece of thinking (`mind/drawing.js`): the plan gives the wish, the Strategist's hand draws it, sees it from above, the front, the side and cut through (`build/picture.js`), and changes it until it is content. The design is kept in the log and as a file in `data/<life>/drawings/` | A building was one line of JSON inside the plan's answer, drawn blind: one had a window over its door, slips in the plan threw drawings away, and small boxes were the easy way out |
| What somebody explains in the chat is kept as know-how (`taught`, `mind/craft.js`) and told when planning, drawing, acting and talking; everybody knows what the others are good at | Only Frida has know-how of her own, and the others are to learn from her |
| Light is told as it is: nothing comes out on a lit spot, but what came out in the dark walks and shoots into it | Our words said a lit place is safe, and they stood outside at night round a torch |
| Work for the time when the project has to wait may be left open (`meanwhile` null) | It had to be filled in every night, so every night became a shift |
| `shelter` takes a size, a depth, a material and a side for a door; what stands already counts as wall (`body/inhabitant/closing.js`). Without any of it, it is the quick cell as before | One fixed hole was the only shelter anybody could think of |
| A place for a building is told with what stands on it and under its floor, whose it is, and where near by there is free ground. Asked about once, never forbidden (`build/ground.js`) | Frida built over the chests and beds of three people: only the cells of the building itself were looked at |
| A second fresh start: the world `highland` with the lives `vegard2`, `toto3` and `frida2`. `valley` and its three lives are at rest, nothing deleted | Asked for by the human. Their memories were full of faults of ours |
| The body can sow, harvest and lead animals with food in its hand (`body/inhabitant/growing.js`), and is told how food and herds renew themselves. No prompt says that anybody should | The human wants larger homes, crops and animals. Nobody ever had any because no body could |
| Somebody who draws a home with less than 40 blocks of free floor is asked once whether a life has room in it | Every home so far was 7 by 5 or 9 by 9. A question, no limit |
| What the world is like no longer begins with beds, and the rule for skipping the night is told in the evening only | Sleep was named 66 to 86 times each time they chose what to want, and all three wanted little else |
| A building begins with its plot (28 Dec, 20:20 UTC). New skill `clear_site`, new finish tests `site_ready` and `stands`; the Strategist is told the order a builder works in, and is asked once when a plan leaves the site until everything is gathered. This steers how, not what, and may be answered with no | In five days of `highland` all 42 plans with a drawing gathered everything first, because the prompt said "the parts are about getting the materials"; each upset began them afresh, and not one wall was set. `build` also refused a floor for want of blocks to climb on |
| Whimsical Toto is kept, and a second Toto (sheet `D`, life `toto4`) is the perfect player: knows all, effective, tidy. A new life, not a new sheet in the old one | The human's test of the brain: if somebody who knows everything still does not build, the fault is in the brain. The old one lies in `data/toto3`, `characters/B.*` and, copied and compared, `data/backup-toto-whimsical-2026-12-28` (with a README) |
| What failed over and over in two days is counted and told (`mind/tries.js`); one work per sheet at the drawing table; what somebody threw near one is an event (`thrown_near`) | The same thing was tried dozens of times with nobody noticing; a house was drawn over by a garden |
| `stored` is a finish test of its own; tunnels stop at furniture; `prospect` counts only ore seen from inside the ground; deep water over ore is told; a furnace can be left to burn (`leave`, `empty_furnace`) | "Put it in the chest" was ticked off while it was carried; a quarry took away a chest with all in it; ten prospecting trips ended after three steps; 69 times out of breath; nine minutes beside a furnace |
| People within 32 blocks are noticed, also behind a tree or a wall, unless they sneak; asking is for those out of sight. They have a line of their own in what is perceived, and where somebody was last seen is kept up to the moment they part | The human: who is close is seen like any other creature. The game itself shows a player's name through walls. Of 35 times they asked where somebody was or did not see them, 27 were within 32 blocks |
| The ready-made `quarry` is gone. Stone comes from `dig_way`, in a shape, size and place of their own; they are told how the land lies for digging down (`body/inhabitant/footing.js`), from the surface they can see | The human, for the second time: everybody digs the same shape. About 1570 stone came from `quarry` and 265 from `dig_way`: most stretches of their own ended after no blocks in the sea or on a slope, and only the ready-made one looked for firm ground |
| They name the places they go back to (`place_named`, given with a plan, own words, only places that are there), and are told how a hole can be gone on with. A block they break is told by an event of our own, `blockDug` | The human: keep the same mineshaft going, "this is the mine". No life had ever recorded a hole: Mineflayer's `diggingCompleted` carries the air that is left, and loses its listeners at a death. What digging by hand costs was never told for the same reason |
| Their places have a sort (home, mine, farm, pen, store, workplace) with the common sense that goes with it (`mind/kinds.js`), worked out from what they have done and told only of places that are there | The human, in so many words: a home is where one sleeps, stores, returns and hides at night, and is not to be destroyed or have a shelter built in it; a mine and a farm likewise. It touches rule 1: the words name sorts of places, never that one should have or want any, and that is tested |
| No path leads through a building; only somebody shut in with no other way breaks out. `dig` leaves a block of its own building alone and `shelter` closes no cell indoors, unless on_purpose is yes. They notice what is gone from what they built, and `mend` puts it back | The human saw Toto break his wall to get in, with a door beside it, and then wall himself in inside. Long ways home ran out of time to search, and then any wall could be dug |
| What they put up only to climb or cross is remembered and told, right after and later; `take_down` takes it away whole. How much it bothers them is a drive, `beauty`, from the character sheet. What lies on the ground has a line of its own, and `pick_up` takes all of it | The human: an aesthetic sense, without restricting them. The path finder's blocks were never recorded, so nobody knew of the pillars they had left |
| They see: after 25 blocks of building, by day and unhurt, at most every four minutes, they step back and look at a picture of it, and `look_at` does it whenever they choose. A model that knows who they are says what is there, what is wrong and how it strikes them (role `eyes`, `mind/looking.js`). Not content: the Director is told, and decides | The human, who had taken it for done: the camera and the critic existed only in the test harness. The build critic judges against a design and never taste; this is the character's own eye. It can be mistaken (1 of 5 saw a bed that was not there), so it is told as a glance, and success still comes from the game state |
| Under fire in its own house, the reflexes shut the house (doors, holes, a missing door) before anything else, and leave a cell of earth for the case that this fails at 6 health or less (`body/inhabitant/house.js`) | The human saw Toto's earth shelter inside his house twice. The first repair covered only the shelter it chooses; these were the reflex. The same reflex ran him out of his own door into a creeper |
| It thinks twice before it takes down furniture it did not put there, and before a new way down within 48 blocks of a mine of its own: said once with what is known, done when chosen again (`mind/second.js`). To have slept in a bed does not make it its own | Frida took Vegard's bed out of his house, believing it hers. Toto began four stairs in one night: his long one had been joined with his cellar, and he was told of its wrong end |
| A bed with no house round it is a `camp`, not a home | "Home" was wherever the bed stood, so the hole Frida slept in was told to be a home, to be kept as it is |
| A third fresh start (29 Dec): the world `meadow` with the lives `vegard3`, `frida3` and `toto5`. `highland` and its lives are at rest, nothing deleted | Asked for by the human. The land there is full of old stairs and pillars, no sheep were found any more, and their memories are full of faults of ours |
| One look in a chest holds good for 8 minutes, or until somebody is seen at it or says something. A hunter is told how many of the kind are left in sight, and that they do not come back by themselves | Toto opened one chest some sixteen times in a day for promised wool, and the sheep near `highland`'s homes were gone |
| Only the Strategist changes the drawing, but it hears of a wrong material from the Planner, and can swap one block for another (`other_blocks`) without a new drawing | Toto had oak stairs and a drawing that said dark oak. The Planner's correction was dropped unheard for ten minutes; a whole new drawing gave other walls and cost him the old ones. The Planner still cannot change the plan (rule 3) |
| Somebody else's building is not cleared by `clear_site` or `build` unless `owner_agreed` is given. The body tells it by worked blocks that hang together and that it did not put there itself | One took down her neighbour's walls all night without knowing it: both skills counted his cobblestone as loose stone. It is a question to the neighbour, not a ban: with a yes both do it. Whether that yes was given is the Planner's word, nothing checks it |
| The basics are done by the body: `get` brings a thing or food with every step in between, `make_way` lays paths, steps and bridges, `fish` fishes, `hunt` takes several of a herd. What is wanted, how much and why stays with the mind. | Whole days went into planks, sticks and walks to a chest, and nothing was left for what they wanted. (29 Dec) |
| Tools take the choice as an argument: `get` has `ways` (chests, craft, smelt, gather, mine, hunt, fish, search) and `within`; `build` has `fetch`, and by itself goes no further than its chests, table and furnace. | Left to itself `build` walked Frida 130 blocks off for wool nobody had asked for. A tool does what it is asked for, and does not choose. Seen in `dev` with every way open: a 5 by 5 hut in one action, 178 s. (29 Dec) |
| A place can be told to all (`share_place`), such as one mine, a store or a bridge. Whether there is one is their own choice. | Each had several holes of its own, and no word for a common one. (29 Dec) |
| Every line said is looked at a second time against what is known; what is not so is said again or left out. | They said they were in bed when they were not, and promised what nobody had decided. (29 Dec) |
| Half of those online asleep skips the night in `meadow` (was all). | One who was awake held everybody in bed for 3 to 9 minutes. (29 Dec) |
| An observer (`npm run observe`) flies over where they live, takes pictures, reads their logs and reports to people. It tells the characters nothing. | Nobody saw the whole: each sees only what stands before it. From the air it sees what no player could, so passing that on would not be fair play, and what to do about it is theirs to choose. (29 Dec) |
| They observe themselves with a tool and not by a rule: `look_at` with `whole: yes` takes in a place as one. Where their last three days went, and what their eyes found wrong and have not seen put right, is known to them all the time. When to look and what follows is theirs. | A look every morning, done for them, was tried for an hour and taken out again: it was a script. They had seen every fault the observer named and forgot it at the next look: Frida was not content with her house 16 looks in a row and was never told so. (29 Dec) |
| What somebody changes by its own hand counts for more than its drawing: `build` and `mend` leave it, and tell of it; `as_drawn: yes` puts the drawing back; a new drawing that has something else there counts again. | Frida took a slab out of her wall so that the ladder held, and her own `build` put the slab back, so the rung fell off, again and again. (29 Dec) |
| Everybody starts with the same know-how (`characters/common.knows.md`): how things are done, never what to want. What a character knows better takes the place of the common words. The tables of the game are asked with `look_up`. What the game's physics does not allow is said at the drawing table. | Knowing alone is not enough: Frida's own book told her to count along the wall, and she counted wrong. Learning everything by trial would be another project. (29 Dec) |
| The observer is part of the loop: `--every` lets it go round by itself, and each report says what is put right since the last. It still tells the characters nothing. | Vegard asked for it in the loop. People see whether a change helped; the characters go on observing themselves. (29 Dec) |
| The first lives (`dev`, `toto`) are at rest: no longer offered on the board, their worlds and memories kept | Their sheets carry other names and ties now |
| A third character, Frida (sheet `C`, life `frida`), joins the new world | Asked for by the human, who described her: warm, social, persistent, clever, structured, and now and then without the thing she needs, though she knows where it lies. Claude wrote the page from that |
| A fresh start is a new world (`valley`) with new lives (`vegard`, `toto2`, `frida`). The first ones keep their worlds and memories. The human wanted one sheet for each person, so the first ones read the richer ones too when they are started again; the old text is in Git | Their memories are full of lessons learnt from faults in our code |

Tried on both lives before it went live, twice each: Toto dreamt of a tall copper tower that friends can see from afar, both times; Halvor of a hall dug deep under his bed, or of his place finished and himself in full armour. Neither was suggested by anything in the prompt.
