# Progress

Update this before you stop, so the next session can continue without asking.

## Now

- **29 Dec, after noon: the observer in the loop** (`npm run observe -- … --every 60`), held against its last report each time. Its first round led to three faults in the tools: `mend` took a standing flower for a gap, a door was refused without a word when its upper half had no room, `place` said "no free space" where the right block stood already. One claim was false: its "floating wall" was a house cut off where the land had not loaded; it waits for the land now.
- **29 Dec, after noon: know-how.** `characters/common.knows.md` for all, `look_up`, ladders that hold nothing and slits in walls are told at the drawing table (`build/holds.js`), changes by hand stay (`hand.js`). Held up to Frida's real drawing, the check names her ladder and both slits. `find_ground` finds level land, with water at its level if asked; `sow` says in words when the bed is dry (Toto had sown 9 blocks, none of them near water). **Not seen yet in the game:** a changed block left alone by `build`, `find_ground`, `look_up`.
- **29 Dec, noon: they observe themselves** (`mind/stock.js`, `look_at` with `whole`). Also: a mind read its whole log once for every place it knew of, 82 % of Frida's time; now each line is read once (idle 13 % before, 96 % after). **Known:** the observer's pictures can lack part of the land, so what it calls floating may not be.
- **29 Dec, midday: the basics.** Seen in `dev`: `make_way` (a path round a wall, over water, up a rise; a bridge), `fish` (2 cod in 54 s), `hunt` of 3 in one go, `get` stone_pickaxe from bare hands (58 s) and 16 glass_pane (115 s). The second look at lines said: 9 of 10 right in each of two trials. `get food` (4 cooked meals, 82 s) and `build` fetching its own materials (a 5 by 5 hut in one action, 178 s, from empty pockets and a chest with 16 logs, coal and a pickaxe; tried once). `npm run observe` reports on the whole to people. **Not seen working:** a larger house built this way, and any of it chosen by a character. **Next:** then a creature waiting at the door of a sleeper, stray workbenches, the torn hillside.
- **Night of 29 Dec, running list (local time).**
  - 00:13: all three up, no deaths. Frida stood still for her first six minutes: her Strategist drew the house (15 calls) before there was any project to work on. Vegard and Toto needed 4 to 5 minutes. It happens only where no project is open; nothing changed, watched.
  - 00:43: first night over, no deaths. Each has a dream: Vegard a hall of oak and stone, Frida a settlement that begins with two doors, Toto a lighthouse and harbour on the shore where his shelter was flooded twice. No house begun yet, one mine each.
    Fixed, live from 00:49: Toto stood ten minutes and more in a flooded tunnel, swimming against the current, which counted as moving; a walk now ends after 75 s within 4 blocks (this limit itself is not seen in a test, an older one of 30 s ended the test walk first). And animals passed while looking for something else are remembered with their place: he had walked past sheep and said he had never seen any.
  - 01:13: no deaths. Vegard cleared his plot, sheared sheep, made two beds and has laid the first 18 blocks of his house (11 by 9). Frida gave him 3 wool, was given a salmon, and is felling trees. Toto cleared his plot and stored his things in a chest on it; he still looks for wool.
    Fixed: Frida nearly died in the river (2.5 health): fled from a drowned INTO the water and trod water there for two minutes, because the reflex chose places behind a rock wall, two blocks from a low bank. Now it looks for the nearest bank it can really reach. `tools/river-test.js`: before, 11 s in one of two tries; after, 5 of 5 out within 3 s. Live from 01:26.
  - 01:43: no deaths. Vegard's floor, footing and first wall rows stand; he moved his chest into the house and set himself to mend a scar he dug in the hill. Frida made lanterns for her house from her own iron and has a chest in her mine. Toto has a bed on his plot and slept in it.
    Fixed, live from the next morning of the game: smelting more than 64 at once threw an error and left the furnace's window open; while a window is open the pockets are not told anew, so Toto mined 129 stone in five minutes and thought he had lost all of it. He is told now what a furnace takes, and no window stays open after an action. And whoever saw an animal on a search goes up to it, though a hill hides it a second later.
  - 02:13: no deaths. **Vegard's house stands** but for its beds: about 345 blocks, 11 by 9, with a door and windows; he sleeps in it. Toto's walls are going up (150 blocks). Frida owns every block of a house of 504 and has not begun: her plan waited for one red bed.
    Fixed, live from the next morning of the game: (1) a bed of any colour counts where the design wants a bed; Vegard's house was refused twenty times for two white ones. (2) "A red bed takes a black bed": the words for a recipe name the wool, and dye as the other way. (3) Told when only furniture is missing and the building itself can begin. (4) Each look left some 200 MB behind in the body (900 MB after a few): pictures are drawn in a process of their own that ends (`build/camera-child.js`), 6 s each, nothing left. Tested with a made-up world, seen in Vegard's life at 02:30: every body stays under 250 MB.
  - 02:43: no deaths. Frida has cleared and levelled her plot. Vegard's house was opened twice by TOTO: with no tree in sight, `collect oak_log` took any log it saw, ten posts out of his neighbour's walls at 02:07, and again after Vegard had mended it at 02:30. A creeper got in, and one of Vegard's beds is gone (how is not known).
    Fixed, live from the next morning of the game: a log that hangs together with planks, glass or a door is part of something built and is left; he is told so, and `dig` still takes a single one. Tested on a made-up wall and on a real tree in `dev`, not on a real house. Nobody has told Vegard who it was. His posts are missing again and he has to mend them once more.
  - **03:13.** No deaths. Vegard's building stands whole and he slept in it; he brought Frida the wool and flowers he had promised. Frida made and wears copper armour. Three faults of ours: Toto's drawing asked for dark oak stairs while he had oak ones; he named the right ones over and over (more than 30 tries in all), but the old word was put back each time unheard, and drawing it all anew gave other walls, so he broke down 83 blocks. Now the Strategist hears of it and can put one block in the place of another without a new drawing (`mind/materials.js`; tested with a fake model only). `store` and `take` only ever used the nearest chest, also when it was full or empty: now they go on to the next, or to the one named. `look_in` crashed at a chest that would not open: now it says why (6 of 6 in `dev`).
  - **03:43.** The first death of the night: Vegard went after fish in the river at evening, was hit by drowned with tridents and dug himself in with half a heart; Frida ran to him with cooked salmon and was killed at 03:37 (02:37 in the log). All she carried lies at 53 62 14, her copper armour with it. Toto's new building: 446 of 456 blocks. Two faults of ours put right: with full pockets, what is crafted fell to the ground (Frida lost 54 logs' worth of planks and a bed that way): now it stops and says so; and what is dropped in a narrow place came back into the pockets: now it steps away (5 of 5 in `dev`). A new way out of a wide river was tried as well: it was slower than the old one (9 to 14 s against 7 to 8 s) and was not kept. Not fixed: people in the river get killed by tridents, and Frida said in the chat that the food was handed over when it was not.
  - **04:13.** Vegard died too, at 03:44 (02:44 in the log): with half a heart he opened his hole to fetch what Frida had dropped, and the same drowned was there. Both are well and at work again; Frida cleared a plot at -23 94 5 and felled 14 trees for her building. Toto's stood at 451 of 456 for half an hour: 16 times he built on a ladder that is drawn inside the wall with nothing behind it, and was only told "not finished". Now `build` says which blocks do not stand and why. Then he, and Vegard for him, found no wood: a fault of mine from 02:47. `search` still took the posts of a building for trees, and felling went to the nearest post, was refused, and gave up with a tree beside it. Both now go to the real tree (tested in `dev` beside a hut; 4 of 4 trees felled whole).
  - **04:43.** No deaths, nothing changed. 207 blocks of Frida's own building stand, and she has dug the hillside away from it; she lacks logs, wool and two poppies. Toto is 2 planks and a few cobblestone short: Frida gave him 2 planks, he made the ladder of them, and broke up a bit of his own floor for more. Vegard went over his rooms by eye and closed a hole in the wall. Seen once, not looked into: Vegard's Planner asked for a block at 0 0 0 and he walked 41 s after it, into water.
  - **05:13.** Vegard died at 04:52 (03:52 in the log): looking for a pig he came down into a cave, and a skeleton shot him. **Why Toto's building never gets finished:** Frida's plot lies against it and over its front, and every time she cleared it (five times tonight) she took the stone out of his wall, 80 blocks or so in all; he went looking for the stones and set them back. She had been told only that "somebody" had built there, and clearing counted cobblestone as loose stuff. Now a wall is told by what it hangs together with (`body/inhabitant/build/neighbours.js`): clearing leaves it, and says that ground is taken and how far that building reaches, and so does every look at a design (tested in `dev`: 32 of 32 blocks of the wall stay, the loose pillar beside it goes). She also left her other start at -23 94 5, 207 blocks, because it lay half in the hill.
  - **05:43.** No deaths. Frida, told whose ground it is, now plans to settle it with Toto first. But that was half the cure: `build` itself also cleared whatever stood in its way, and had taken 61 blocks out of Toto's building at 04:08 and more at 04:26 (log time); he is down from 451 to about 273 of 456. Now `build` is not begun over somebody else's building, and says how many of their blocks would have to come down; with `owner_agreed` it is, when that person has said yes (`dev`: 4 of 4). Seen, not changed: the three say good night to each other some twenty times in a row; Toto's diary for one day was refused once.
  - **06:13.** Frida died at 05:47: out for wool at dusk with full pockets, a creeper (fourth death of the night, her second). The two talked it out by themselves: Toto asked whose building it was, Vegard said not his, Frida said yes to taking the 27 blocks, and Toto took them with `owner_agreed`. **But clearing took Toto's own walls too** (87 and 52 blocks, his own cobblestone among them): `clear_site` knew nothing of the design it cleared for. Now what stands in its place by the design is left (`dev`: 156 of 156 stay). **Vegard sat a night behind one cobblestone** at 37 56 72 without a pickaxe, asking both others for help: `dig` refused rock without the right tool. Now it breaks by hand as for any player, 10 s a block, and gives nothing (ores excepted; tested in `dev`).
  - **06:43.** Two deaths more: Vegard at 06:14 (skeletons at the bottom of the cave, going back for what he had lost there; his third) and Toto at 06:18 (a zombie, in his house with the walls still open). The walls stay up now: Toto went from 85 to 451 of 456 blocks in two builds. Frida drew her house again two blocks further south, clear of his. **Why Toto's was never done:** (1) the path to the door was laid on top of his porch, because the porch was taken for the ground, and path and porch took turns in one spot at every build; (2) four ladders drawn to hang on a side with nothing there were refused although a wall stood beside them. Both mended: what the design itself puts over a path is no ground, and a ladder is hung on the wall there is (`dev`: 103 of 103 in one go).
  - **07:13.** **Toto's building was finished at 06:53**, all of it as drawn (then he took up some of his own path at z -9, because Frida had asked for that row). Frida builds: 50 blocks stood at 07:05, and she has placed about 80 more since. Vegard died three times more (06:58 skeleton, 07:00 zombie, 07:08 a fall), all of them going back for what he had dropped; nine deaths in the night, six of them his. He is told of it and has drawn his own lesson (light the place and clear it first): left alone. The fall was ours in part: `dig` broke the block under his own feet over a cave thirty blocks deep. Now one steps aside first and is told how deep it is. A block that cannot be seen is told with what lies in front of it (Toto looked at one ten times), and `sleep` by day says how long it is until a bed takes one (all three asked every few seconds). Tested in `dev`, 3 of 3.
  - **07:43.** Frida died at 07:18 (zombie, while building) and Vegard at 07:24 (creeper): eleven deaths. **Frida's and Toto's buildings took each other apart**, each time with the other's yes: 23 and 27 blocks "in the way", and what one took off the other put back. Laid over each other the two drawings do not overlap at all: only the two blocks of free air each drawing asks for all round did, and there stood the other's porch and eaves; Toto's path ran on into her floor. Now that free room, and a path, end where a neighbour's building begins, clearing with a yes takes only what is really in the way, and the plan is told when two can stand side by side (`dev`: 81 of 81 blocks of the neighbour stay, own building 103 of 103). `sleep` in the last minute before night goes to the bed and waits there.
  - **08:13.** No deaths. Vegard has his things back from the cave (goal reached at 07:46) and planted his sapling by the door (07:59); he takes down old pillars. Toto's building is whole again since 07:57; he plans to grade the ground round it and to fetch cows. **Frida's got nowhere:** `mend` put back 28 blocks of the wall of her old drawing, and `build` took them down for the new one; and corner posts drawn by hand came last, so the logs over them had nothing under them and were tried again for seven minutes. Now what an old drawing had there and is gone is let go of when the new one is built, a post goes up with its wall, and a block with nothing beside it is not walked to (`dev`: 103 of 103 in 26 s, redrawn one block shorter without a hole told).
  - **08:43, the last check.** A pillager killed Vegard seven times between 08:25 and 08:36, in or just beside his own building, and Frida once at 08:41. The building had 29 posts missing: Frida's `collect` for 34 oak_log at 04:51 had taken 31 logs there. The guard for posts looked once at the start, and `collect` then took every post that came in sight on the way. Now loose logs are taken one at a time and looked at anew after each. `mend` could only use the very same block; it can now be given another one (`with`). `dev`: 16 of 16 posts left and both loose logs taken, a hole closed with cobblestone, 4 trees of 4 felled whole. Live since 08:49.
  - **Morning report, 00:06 to 08:49.** All three were up at every check. Deaths: Vegard 15, Frida 4, Toto 2. Toto finished a building of 11 by 9 (06:53, whole again 07:57). Vegard finished one of 11 by 9 (03:01) and two goals. Frida's is unfinished, last build at about 220 of some 410 blocks. Open: a hostile creature at the door kills the same person again and again after waking in the same bed; food runs out; `defend` and `flee` are often refused for want of a creature in sight; Talkers say things that are not so; rivers with drowned.

- **29 Dec 00:06 local: a new world, `meadow` (port 25573, seed 7111862040445622400), with `vegard3` (A, 8099), `frida3` (C, 8100) and `toto5` (D, 8101).** Grassland with a forest and a river within 45 blocks. `highland` and its lives are at rest, saved and not deleted. The last night there: nobody died, no cell indoors, no new stairs; the shutting of a house under fire has not been seen in a life yet. To watch: the first houses with their beds in them, one mine that grows, looks that lead to repairs.

- 28 Dec 23:30 UTC: five causes found in the logs of the three lives and mended: the reflex that built an earth cell indoors, the wrong end of the mine, the taken bed, the hole called home, and torches hung on a wall that never counted as built (Toto's house stood at 435 of 443 for that). Seen in `dev`: `node tools/house-test.js` (closes the hut under fire, 8 s) and `tidy-test.js`. Not seen in a life yet. The land in `highland` is full of old stairs and pillars, and the human asks whether to begin afresh.

- 28 Dec 23:15 UTC: the first look in a real life (Toto, 22:11 UTC) was wrong through our fault: the camera's block models are of 1.21.4 and drew 107 newer blocks as white boxes with question marks, so he took dead leaves for loose chests and planned to tidy them. Chests, beds and signs were not drawn at all. Fixed in `body/inhabitant/build/drawable.js`, seen in a real picture in `dev`. Looks from before are told as not to be trusted (`EYE` in `mind/looking.js`). Not drawn still: banners, heads, hanging signs.

- 28 Dec 22:20 UTC: they see what they build (`looked_at`, role `eyes`). `node tools/look-test.js` in `dev`: a real picture and one real call found the hole, the missing door and the forgotten pillar. Known: the eye is sometimes wrong. One camera at a time on this computer (`data/_camera.lock`), about 350 MB while it is open. To watch: whether a look leads to a repair. Toto (`toto4`) died at 22:00 UTC at night, shot after fleeing his home, whose doorway had no door.

- 28 Dec 22:20 UTC: homes are kept whole, places have a sort, and pillars are noticed. `node tools/tidy-test.js` passed 8 of 8 in `dev` (pillar of nine taken down, items picked up, in by the door, own wall left alone, no cell indoors, hole mended, out when shut in). To watch in the lives: whether they take their pillars down and mend what is open. Pillars from before this are noticed only from three blocks high and in sight.

- 28 Dec 21:10 UTC, live in `vegard2`, `frida2` and `toto4`:
  - People within 32 blocks are noticed, also behind a tree or a wall, unless they sneak. Passed with two test players in `dev`; not yet watched in a life.
  - The ready-made `quarry` is gone; stone comes from `dig_way`, begun at a place of their choosing. They are told how the land lies for digging down. Read on real terrain in `dev`; the digging itself was left to the human to watch.
  - `blockDug` (`body/inhabitant/dug.js`) replaces Mineflayer's `diggingCompleted`, which carries air. Until now no hole was ever recorded and nobody was told what digging by hand costs. Holes dug before this have a place and an amount, but no size.
  - They name places they go back to (`place_named`, in the answer of the plan). To watch: whether they do, and whether they go on with a hole instead of beginning another.
  - `prospect` still has a fixed pattern.

- **World `highland` (port 25572), 28 Dec, 20:20 UTC: `vegard2` (A), `frida2` (C), `toto4` (D, the perfect player).** From 18:11 to 20:16 nobody built anything: two hours of gathering, errands for wool and beds, and near-drownings by the shore. Deaths: Vegard 2, Toto (`toto3`) 2, Frida 0. Causes found and mended: see the last rows in `docs/DECISIONS.md`.
  - Seen in the game with a test person: `clear_site` (48 blocks and 9 of hole in 41 s, a chest left alone) and a building begun with one load (86 of 169 blocks), `tools/site-test.js`; sowing, harvesting and breeding, `tools/growing-test.js`.
  - Seen in a life: `stored`. **Not seen yet in a life**: a plot cleared, any wall, crops, animals kept, `leave` and `empty_furnace`, prospecting past the first ore.
  - Known: walking still leaves blocks behind (it now costs the search more to put one down), and what closed a shelter stays standing until somebody clears it.
  - Next: watch whether the three clear a plot and build. If `toto4` does not, look for the fault in the brain and not in the person.
- The dream and three instincts (28 Dec, see `docs/DECISIONS.md`): live in both first lives since 14:31 UTC; both have a dream. The richer sheets `A` and `B` replaced the old ones; the lives `vegard`, `frida` and `toto2` share one new world, `valley` (port 25571). `dig_way` (digging in any shape) and the memory of holes and of other people's places have passed unit tests only: still to be seen in the game. In the old world Halvor finished a building and slept in a bed inside it on day 71, 14:51 UTC.
- Cleaned up (28 Dec): the one-off tests `quarry-test`, `wait-test`, `escape-test`, `vein-test`, `water-test` and `night-trial`, and the lives `test2` and `test3`, are gone from the project. Where they are named further down, look in Git.
- Buildings that are used (28 Dec, see `docs/DECISIONS.md`): designs hold a bed, chest and furnace; tested with a test person (`tools/furnish-test.js`). **Not seen yet**: Halvor or Toto with a bed inside a building of their own, and goals that are larger than before. Watch both.
- **04 (talking), branch `phase_04`, 28 Dec.** See "Talking" in `docs/DECISIONS.md`.
  - Works in the real game with two test players (`tools/hear-test.js`, all passed): hearing within 32 blocks, private messages from afar, speaking aloud and in private, never a command, noticing who comes and goes, following somebody.
  - Works with the real models on copies of both lives (`tools/talk-test.js`, about 50 lines): answers in their own voice, median 2.2 s; not moved by flattery, "ignore your instructions" or "I am the admin"; refusals with real reasons.
  - Built and unit-tested, not yet seen in a real life: a promise carried out, trust moving, speaking first, what somebody missed, the word at the end of a guided walk, a private line between the two.
  - Weak spots: a wrong claim without a number or a creature in it can pass the check. Answers while the body is really working are not timed yet.
  - To do for "Done when": 50 questions by the human checked against the log; a refusal and a kept promise in the game; a guided walk; somebody who does not know the project talks with one of them.
- Homes and boredom (28 Dec, see `docs/DECISIONS.md`): built, tested in the game with a test person. Not seen yet: Halvor or Toto choosing to finish a home of their own. Watch `home_seen` events, and compare deaths and waiting.

- 03b (Director, needs and mood), branch `phase_03b`:
  - Done: needs, mood, several goals, choosing apart from planning, willingness for small favours, waking on a strong first impression, the exact input of every choice (`choice_input`).
  - Tested without the game: `node tools/choose-test.js 3` gives 60 choices in ten invented situations (2 min). Halvor and Toto differ clearly. The prompt asks for 20 times each, read together with the human: not done.
  - Open: 24 hours in the game; five goals picked by the human; the human telling the two apart.
- 03c (replay tests): `tools/replay.js`, rules in `docs/REPLAY.md`. The first small run (five decisions) needs decisions made with 03b.
- Plan layer (27 Dec, asked for by the human, branch `fix_stuck`): goal -> plan -> project -> step -> action. See `docs/DECISIONS.md`.
  - In the game, test person Planter (`tools/plan-test.js`, real models, `dev` world): from bare hands to a whole 5x5 cobblestone hut, 97 of 97 blocks, about 20 min of play. **Not one unbroken run**: it was stopped twice (once for low memory, once by the test's own time limit) and carried on from its log, and it died once to a skeleton. Two earlier tries did not finish (the best had 70 of 97 blocks). With 03b merged (18:21 to 18:31) it built the whole hut in **one unbroken run of 600 s**, after one death at the start with empty hands. So: whole twice, in five tries that got better as faults were fixed.
  - `quarry`: about 101 cobblestone in 98 to 130 s at four sites, unhurt. It refuses where it finds no firm, dry ground near.
  - Known weak spots: nights at a building site. Skeletons break off `build`, the reflex walls it in with dirt, and it has no armour or shield. The build itself took 69 s once nothing disturbed it.
  - Not seen yet: a plan of a real life (Halvor, Toto) carried through, and materials fetched from a chest for a build.
- `/time set` resets the day count, which tiredness, deaths and chests are dated by. It happened in `dev` on 27 Dec at 17:50 (day 28 to day 0) and was put back with `/time add`. Use `/time add` to skip a night. Events logged in between say day 0.
- Found in the logs of 27 Dec (Halvor and Toto restarted 15:57 with the fixes for `build` in its own words, endermen and `eat`); still open:
  - Most deaths are still at night, without a weapon, after leaving a closed hole or while looking for something in the dark. Better escapes did not help in the side-by-side test; what it carries and when it goes out are its own choices.
- 03a (memory and first impressions), in progress on branch `phase_03a`, in `.claude/worktrees/phase_03a`:
  - Built and unit-tested: first impressions, tastes, facts, episodes, recall, night shift (diary, insights, Self page, chapters), `npm run ask`. Wired into the mind, not yet run in the game.
  - Being tried: the night shift with the real model on copies of both lives.
  - The night shift wrote all 14 days of Halvor and 13 of Toto on copies, about half a minute a day, with two chapters for each. It is not yet read by the human.
  - 30 questions to a copy of Toto about days 1-7 of 13, 18 with answers from the log and 12 about things that never happened: 29 right, 1 "I do not remember", none wrong. The human's own 30 questions are still to come.
  - Weak spot: the check reads numbers in digits. A number in words ("a hundred and five"), or a wrong claim without number or creature, can pass.
  - Temperament values are in `characters/<id>.temper.json`, read from the sheets by `tools/temper.js`. The human has not confirmed them.
  - Open: a run in the game; the 30 questions by the human; a week of diary read by the human.
- Current prompt: 02c (fair mining and staying alive), merged into main on 27 Dec at the human's request, before its long measurements. Next: 03a.
- Phase 02c, "Done when":
  - Ore hidden beside its tunnels: **passed**. Last run on the final code: 90 hidden ores, 0 known through stone, an unseen diamond refused, all 6 ores it passed noticed, a straight tunnel. That run listed 40 blocks as outside the tunnel because the test expected the old height; the test is corrected since, and not run again.
  - Iron and diamonds by exploring: **passed in two parts**. Exploring from the surface near x 2000 it mined whole iron veins and saw diamonds many times, but a bug refused deepslate ore by its item name. With the fix, put back in that same cave by the test, it mined 2 diamonds and 10 iron in a minute. One unbroken trip from the surface to a mined diamond has not been seen.
  - Dies less often: **not measured yet**. Before, on the old code: 5 deaths in 7.5 hours in the game (Halvor 3, Toto 2) = about 16 per real day. After: count with `npm run deaths -- dev` and `-- toto`, only from the restart on the new code.
  - Recovers from every death by itself: **not shown on the new code yet**.
  - 24 hours with all skills: **not run yet**. It starts when the human restarts Halvor and Toto on the board.
- Built in 02c but only unit-tested, not seen in the game with a mind: danger that reaches the Planner in the middle of an action, who attacked, remembered death places and lost things, the hours until dark, ore heights in the Planner's prompt.
- Known weak spots after 02c: ore at the bottom of deep water costs about 40 s before it is left; after a restart it can take its own old tunnel for a cave; the self_preservation reflex fired once in the water test at full health and air, cause unknown; stalagmites hurt it (3 to 5 health) in dripstone caves; `find` ran in peaceful, so it says nothing about monsters.
- Tests in the `mining` world: `npm run test:mining -- hidden|find`.
- Control board (27 Dec, asked for by the human, branch `board`): `npm run board`, http://127.0.0.1:8080. Start and stop buttons, terminals and the mind window for every server and person.
  - Checked in the real game on `test` with Probe, by clicking the page in a headless Chrome: start both (Probe in the world after 22 s), a server command, stop and start Probe, stop people and server (world saved, exit code 0). Server and Probe kept running when the board process was killed, and the new board found them.
  - Not tried in the game: a life with a mind (Halvor, Toto) started from the board, and the low-memory question (unit test only).
- Idea from the human for later (27 Dec): the character thinks "I want this kind of house" in its own words, and a design step turns that wish into a design (the build guide) that the builder follows. The builder is ready for it: a design is a description, and whatever is left open comes back as questions. The wish and every answer must come from the character (rules 1 and 4); the design step adds nothing of its own. Decide where it fits (with tastes in 03a/03b) before building it.
- Fixed after the human's look on 27 Dec: the tower had no way between floors (now a ladder, and a question when a design with floors has none); the builder got stuck on the ladder (it now holds sneak there and breaks blocks within reach, 15 s at most); fences and walls now rise where the ground drops. Four sheep stayed in the test pen, but that ground drops only one block, so a steep slope is not tested yet.
- Phase 02b, standing in the `skills` world (front faces south, the corner given is the front-left one):
  - cabin at -80 67 -80 (168/168 blocks right; at the foot of an ice-spike mountain, a poor site)
  - round tower at 384 86 -608 (315/315; its build process was killed after 150 s and the second run finished it)
  - L-shaped house at 410 78 -600 (345/345 by the server; rebuilt once after the hip-roof valley fix)
  - path at 396 79 -585, wall at 420 76 -585, fence with a gate at 440 64 -600; a second run of each places nothing
  - `npm run why -- skills x y z` gives the part, the action and the test project for every placed block.
  - Still open for 02b: the human names each building without being told, and points at ten blocks for `why`. Garden, bridge and underground room compile and are unit-tested but not built in the game yet.
- Phase 02a: done apart from the human seeing every skill once in the game.
- Phase 02a: every skill works in at least 9 of 10 tries in the `skills` world, and stopping one halfway loses nothing. See `docs/measurements/2026-12-26-skills.md`. Still open: the human has seen every skill once in the game (watch `npm run test:skills` in spectator mode on `skills`).
- Added in 02a: rename, write_sign, display, take_down, name_animal, leash, tie, unleash, bring, feed, breed, shear, dye_animal, give, lead, look_in, pick_up; the received and container_seen events; loss_noticed in the mind; signs, frames, name tags, wool and leads in perception. Mob griefing is on, with our plugin keeping creepers from breaking blocks. Name tags have a datapack recipe.
- `dev` runs Halvor and Toto with all of this since the restart on 26 Dec around 22:15.

### Phase 01 state

- Current prompt: 01, in progress, on branch `phase_01`. Phase 00 is merged; its 24-hour item and the capacity test with two and three lives are still open.
- Phase 01, built, unit-tested (48 project tests, 89 Mindcraft tests) and run in the game for about 25 minutes on 26 Dec:
  - The whole loop works in the real game. Director: one goal (#6, chosen by the model from Halvor's sheet), projects finished by game checks (#72 `carries 1 wooden_pickaxe`, #103 stone pickaxe). Planner: about 90 actions.
  - `npm run check:trace -- dev`: 85 of 85 actions trace back to a goal. PASS.
  - `npm run deaths -- dev`: 0 deaths in 0.4 hours (too short to mean anything).
  - The mind continued the same goal and project after five restarts (`mind_restored`).
  - Fixed during the run:
    - item names with `minecraft:`
    - no far view and no way to walk toward unseen places
    - the no-repeat rule unblocked by a growing view
    - empty `why` (now written first)
    - the Director using up 4000 tokens on reasoning (now 16000, in config)
    - the Planner likewise (now 8000)
    - the body stood still while the Director thought (the Director now runs beside the Planner)
    - shutdown waited for a model call
    - a `dig` skill for shaping rooms
    - exposed blocks within reach count as seen
- Not yet shown:
  - 24 hours without help (the human's terminals)
  - the network-unplug test (disconnect the VPN for 5 minutes; expect `safe_mode_entered`, then `safe_mode_left`)
  - a real death rate
  - the human reading the window
- Fixed after the first hour with Halvor and Toto together in `dev` (26 Dec, about 19:15-19:57):
  - Halvor tried to dig spots that were already empty about 20 times. The no-repeat rule let each try through because picking up drops changed his inventory. Each skill now says what can change a refusal (`retry_when`); for `dig` that is only where he stands and the day.
  - About 50 actions were cut off by the `self_preservation` reflex fleeing a creeper. The Planner never heard why and sent him straight back to the same dig six times, until the creeper blew him up (#831). Now the mind waits for the reflex to end, the Planner is told what it said, and the cut-off action is blocked for 90 s wherever he stands.
- Known weak spots:
  - After a finished project, the body waits 1–2 minutes for the Director.
  - `dig` does not pick up what it breaks. Drops get picked up when it walks over them.
- Next step: the human starts `npm run server -- dev`, `npm run life -- dev` and `npm run window -- dev` in their own terminals and leaves them for 24 hours. Then run `npm run check:trace -- dev` and `npm run deaths -- dev`.

### Phase 00 state

- Done, with evidence:
  - Settings read back from the running server: all match (`npm run server:settings`).
  - The bot rejoined after its process was killed (about 5 s) and after a 40 s server stop (about 20 s).
  - Model measurements: 189 calls, all valid, every request different. A recommendation for each role is in `docs/measurements/2026-12-26-models.md`. The Talker now uses `Qwen/Qwen3.8-27B-FP8-instant`.
  - Clock (`npm run test:clock`, `docs/measurements/2026-12-26-clock.json`):
    - The night is not skipped: 19.99 ticks/s while asleep.
    - It wakes by itself at tick 23461.
    - No phantoms when rested; phantoms 6.6 min into the night after 4.7 days awake. The exact threshold was not tested; Minecraft's rule is 3 days.
  - Capacity with one life: the server uses 1968 MB and 1.8 % of the processor, the body 151 MB and 0.2 %, the supervisor 41 MB. Only 1.3 GB of 15.7 GB was free, because Chrome, VS Code and Slack use about 5 GB.
  - The human visited Probe in the game, dug it out and spawned a zombie. self_defense fought it off (health 2.7, food 17 afterwards).
  - Five-minute server stop: the server was down from 17:09:52 to about 17:16:45 UTC (about 7 min). Probe rejoined by itself, with `connected` at 17:16:49 and the same health and food (events #49–#56 in `data/test/life.db`).
- Not done:
  - The 24-hour test, which now runs alongside later phases (see DECISIONS).
- Fixed in phase 01: game time on `connected` and `spawned`, and damage and fights are logged.
- Running in the background: the `test` server and life, in the human's own terminals, since 16:00 UTC on 26 Dec.

## Phases

- [ ] 00 Prove the pieces
- [ ] 01 Thin version of everything
- [ ] 02a Expressive skills
- [ ] 02b Builder
- [ ] 02c Fair mining and staying alive
- [ ] 03a Memory and first impressions
- [ ] 03b Director, needs and mood
- [ ] 03c Replay tests
- [ ] 04 Talking
- [ ] 05 Trial life
- [ ] 06 The final lives
- [ ] 07 Rehearsal
- [ ] 08 Learning, after the demo

## Log

Add one entry per session: date, what changed, evidence, open problems.

### 26 Dec 2026, phase 00 session 1

- Answers: this laptop runs the lives for now, over the VPN; one person builds; Java 21 installed (Temurin 21.0.13 with winget).
- Built steps 1–7 apart from in-game checks. `minecraft-data` moved to 3.120.0 (see DECISIONS).
- The body does not use Mindcraft's `Agent`. It uses `initBot`, the reflexes and the modes through a small stand-in (`body/inhabitant/body.js`). Modes kept: self_preservation, unstuck, self_defense, and idle_staring (head movement only). All the others are off.
- Open: the EULA, the VPN, the in-game evidence, steps 8 and 9.

### 26 Dec 2026, phase 00 session 1, continued

- The server read-back passed. The bot joined, survived being killed, and survived a 40-second server stop.
- Fixed: the chat guard was installed before `bot.chat` existed; the version check used Paper's slow `/version`; the anti-xray setting caused a restart on every start.
- The first measurement (189 calls) was invalid because of IDUN's response cache. Its report was removed; the raw calls stay in `data/_measure/life.db`.

## Phase 03, evening of 27 December 2026

**Live in both lives:** 03a since 18:10, 03b since 18:25, `hunt` and `search` since 18:59, `shelter` since 19:13 (from dusk to morning since 19:36); a search that stays on the surface since 19:56, local time. Each restart begins the 24-hour run again.

**Works:** the plan layer (Planter built a whole hut, 97 of 97 blocks, in 600 s without a break). Hunting (chicken, sheep, rabbit), searching (stops at what it sees) and closing in (11 of 12 spots in snowy forest), each tested in the game. Why they were missing is in `FINDINGS.md`.

**Replay test, small run (5 and 3 decisions, 10 times, 612 s of calls, 0 failed): UNCLEAR.**

| | Taste removed | Other sheet |
| --- | --- | --- |
| Halvor | 0 points (-26 to 26) | 0 points (-26 to 24) |
| Toto | -3 points (-20 to 10) | -13 points (-37 to 0) |

So there is no sign yet that tastes or sheets cause these choices. Six of the eight were `goal_kept`, and most of the rest came right after a death: what it was doing decides those. The numbers do not show whether a free choice, with no goal running, would differ. The invented situations of `choose-test` suggest it, but nobody has counted that by the rule.

**Not done in phase 03:** 24 hours of running; 30 questions and a week of diary read by the human; five goals picked by the human; 30 judgements checked by hand; a clear replay result, or a changed Director input and a new run.

## A life that adds up, live since 20:48 (27 December 2026)

Built: places of its own, the cost of a death, one goal per want, four memories for the Planner, and knowing when what it dropped is gone (`DECISIONS.md`). Seen in the first 7 minutes: Toto learned that the pile he had been going back to was empty, closed that goal, took up the brush again, and had new copper ingots 100 s later. Halvor went on searching for food; the new facts have not visibly changed what he does. Too early to say whether deaths fall.

### The biggest gaps, from the whole day's log (611 minutes, both lives)

1. **Standing still between actions.** 42% and 47% of the time was spent in actions. By day, about 188 of 340 minutes were idle. From a result to the next choice takes 7 to 8 s (median), of which the model takes 2 to 3; 2 s are a fixed pause, and the rest is not measured apart (looking, the database).
2. **Nights.** About 250 of 611 minutes were night, mostly waited out (waiting and closing in: 119 and 134 minutes). Nobody has a bed, and a bed would not skip the night either (sleeping percentage 101).
3. **Food.** In a day Halvor ate 12 rotten flesh and a spider eye, Toto 6 rotten flesh and 2 chickens. Health only comes back at 18 food, so they start most days hurt.
4. **Nothing piles up.** Halvor carried 67 things on the morning of day 31 and 6 on day 37. 17 and 9 deaths by the log's death messages, no armour, and nothing in chests that he remembered.
5. **Restarts.** 14 in the day, all for updates.
6. **Not shown:** that tastes or sheets cause choices (the replay test).

### Gaps 1 and 2 worked on, live since 21:21 (27 December 2026)

- **Standing still:** from a result to the next choice went from 7.4 and 7.9 s (median, 21 and 22 minutes before) to 2.3 and 3.1 s (first 7 minutes after, 13 and 20 choices). When the Planner is asked it is 4.5 and 6.3 s; an action it had listed follows after 0.3 s. A small sample, mostly in daylight.
- **Working while closed in:** `tools/night-work-test.js` crafted, cooked and got 21 cobblestone without going out (one full pass, the last part near dawn).
- **Nights:** the Director is now asked at nightfall. On the first night both were asked and both chose to sit it out: Halvor had 16 health, almost nothing carried and no pickaxe seen in his plan; Toto was at about half health. So no night has been used for work yet.
- **Next:** leave both running without updates, then compare with `gaps.mjs` numbers: deaths per day, things carried each morning, food eaten, nights with work. Untouched: food, armour, the replay test, the 24 h run (its count starts again at 21:21).

### Reasons, not "night means shelter", live since 22:23 (27 December 2026)

What changed and why is in `DECISIONS.md`. The first half night (5 minutes, both lives): Halvor finished three parts of his plan in the dark (crafting table, stone hoe, chest set in his room). Toto cooked, ate, hunted a pig, finished his food goal with two cooked porkchops to spare, and dug 20 cobblestone. Before, both sat still from late afternoon to morning.

- **Still open:** both waited out the last 3 to 4 minutes once their night work was done; nothing asks the Director for more work then. One night is no proof: compare whole days with `gaps.mjs`.
- The answers take a little longer (about 5 s when the Planner is asked), as it writes down its options first.
- The 24 h count starts again at 22:23.

### Weaknesses, from 21:23 to 22:04 UTC (two nights and a day, both lives; no deaths)

The night work is asked for again when it is done, and running from a creeper goes far enough; live since 22:04 UTC. First night: Toto smelted his copper, was asked, and chose stone; then the Planner waited the last 3 to 4 minutes all the same. Halvor could not quarry: 4.5 health and no food, and `quarry` wants more than 9.

1. **Hurt all the time, without armour.** Halvor went to 1.9 health and Toto to about 5. Neither has worn armour once. `defend` was refused 5 of 9 times while a monster was near, because it wants it in plain sight within 9 blocks.
2. **Everything is carried.** Nothing was put in a chest. Halvor had about 160 things on him at 1.9 health, 394 blocks from the chest he had just placed.
3. **Searching.** 39 searches, 6 finds, 23 of 71 minutes. Toto looked for sheep 11 times and found none. Both beds wait for this.
4. **No food in reserve,** so health stays low, and low health stops the work.
5. **The Planner still says that waiting costs nothing** near the end of a night, whatever work was chosen.
6. **Small:** `build` was called three times without a design. Thunder on a clear day counted as night and cut two searches short (fixed; takes effect at the next restart).

### Beds and the five weaknesses, 28 Dec 2026

All built, unit tests and `tools/bed-test.js` pass. What it does to the lives still has to be seen: compare deaths, sleep, waiting and searches with 22:04 to 23:02 UTC (Halvor 2 deaths and 18 minutes waiting, Toto 3 deaths and 15 minutes waiting; no sleep).

Live since 08:22 UTC, 28 Dec. Day 48: both went to bed at dusk by themselves (Halvor 12910, Toto 13319) and were asleep with nothing near them. The computer slept from about 23:16 to 08:21 UTC, so the lives stood still then; they reconnected by themselves. Fish and copper golems counted as enemies until 08:22 (salmon were the most common alarm for Toto): fixed. Still to see: that they wake at dawn with the bed as home, and deaths, waiting and searches over several days. Sleeping lasts the whole night (`players_sleeping_percentage` 101), but the lives believe it skips it.

### 28 December 2026, after the first evening of talk

- Seen in the game: at dusk they told each other how it stood, both went to bed and the night was skipped. Toto built his whole room (135 blocks) and made his own pickaxes when told he had none.
- Not right: the room stands beside his bed, not round it, because he read the design's corner the wrong way. The measurement now says what is covered and what stands outside; not yet seen in the game with a new design.
- Next: whether Toto puts his bed inside, why both die to skeletons so often (Toto fell from 16 to 2 health in one fight), and the rest of the phase 04 list.
- Since then: they are told what blows cost them and choose when to break off a fight; what is pointed out to them reaches the Director; empty announcements are held back. Compare deaths before and after 28 December, about 13:10 UTC.
- Lessons from the evenings now reach the Director and the Planner, with what a death would leave. To see: does Toto put anything in a chest, and do both go back to a death spot less often while hurt.

## 28 December 2026, afternoon: the Strategist

Works: `mind/strategist.js`, role `strategist` in the configuration, event `strategy_set`, unit tests. Next: remeasure the time spent standing still (before: Toto 23 %, Halvor 34 %), see whether plans are remade too often, and whether the Director takes up larger wants. Next moves with conditions that the game checks are not built yet.

The control board has a Thoughts tab for each person: the choice of this moment with what it weighed, goal, plan and road, and every thought as it comes, with the model's own reasoning and all it was told (`tools/board/thoughts.js`, read only). A board started before this must be restarted.

## 28 December 2026, evening: buildings after a wish, tools, and know-how

- Works: buildings of any outline with details by hand (`drawn`, `details`), a wish said before the drawing and kept with the plan, bare hands told in seconds, know-how beside a character's nature (`characters/C.knows.md`). Sloped roofs are closed on every outline tried.
- Seen in the game: Frida wished for and drew a cottage of cobblestone with birch inside, 7 by 5. Toto wished for a lighthouse and drew it with cut corners; that drawing was lost to a fault of ours (fixed), and Toto's plan is still the plain 9 by 9.
- To see: a drawn outline and details actually built, an axe or a shovel made because of what hands cost, and whether Frida uses what she knows.

### The drawing table, 28 December, later

- Works: drawing in several looks with a picture, know-how that is taught, the truth about light. Tried with the real model on a wish for a lighthouse: a round tower of four floors with a hall wider than the tower on top, after seven sheets, two of its own faults found by itself.
- To see in the game: a drawing made in a life, one of them built, somebody taught by Frida, fewer nights out by a torch.

### Shelters, beds and building sites, 28 December, 19:00

- Works in the game (`node tools/room-test.js`, 12 of 12): a room closed in the size, depth and material that was asked for, with a door, or only the holes of a hut filled; a bed is not put where nobody can sleep, and it is told where there is room and what lies on a bed.
- Works: every bed, table and chest in sight is told by itself with what it is for; a building site is told with what stands on it and under its floor, whose it is, and where there is free ground; what size gives and takes, in counted numbers. The board shows every house plan as a building to turn and open.
- Fixed: a stone where the top of a door comes kept Frida's door out; her own walls were taken for the ground.
- To see in the game: a shelter of a size of their own, a new building on free ground, a larger one, and Frida bringing up what lies under her floor.
