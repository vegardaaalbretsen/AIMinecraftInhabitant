# Findings

Facts that were checked before the project started, so nobody has to rediscover them. Add new ones at the end of the right section, with the date and how you checked.

## Mindcraft

Read in its source at commit `a678dd2a9a63a701b5b6de41af6f2fc021310947` (14 December 2026). Paths are relative to the Mindcraft folder.

### Installing it

- **A plain install breaks silently.** On 26 December 2026, with Node 22.24, `npm install` ended with exit code 0. It had installed Mineflayer 4.39.1, and the patch `patches/mineflayer+4.39.0.patch` failed to apply. Mindcraft ignores `package-lock.json` in Git and uses version ranges, so this will get worse over time.
- **What to do:** pin the exact versions named in `patches/`, commit a lockfile, and make the install fail when a patch fails. This fix has not been tested yet, so test it first.
- The camera's native package (`gl` 8.1.6) installed on Node 22. Rendering has not been tested. On a Linux machine without a screen it may need a virtual display.
- The README recommends Node 18 or 20, but Mineflayer 4.39.1 requires Node 22 or newer.

### Behaviour that would choose for the character

- `profiles/defaults/survival.json` turns on `hunting`, which kills animals within 8 blocks whenever the bot is idle. It would kill an animal the character is fond of.
- `item_collecting`, `torch_placing` and `aggression` also act without being asked. They are defined in `src/agent/modes.js`.
- Keep `self_preservation`, `unstuck` and `self_defense`, plus `src/agent/reflexes.js`, which runs 20 times a second.
- `cheat` must stay off. In that mode, skills use `/setblock` and `/tp`.
- `self_preservation` does more than escape. On 26 December 2026 the test bot dug down and closed the gap over its head when a zombie and a skeleton came close at night ("Walled myself in against the zombie." in `data/test/body.log`). It then stayed underground, because nothing tells it to come out. This changes the world and may be a choice that belongs to the Planner. Decide in phase 01 or 02c.

### Things that would break the illusion

- At login, `src/agent/agent.js` sends `/skin clear`, or a `/skin set` command. With a skin plugin installed, that would remove the character's face.
- `settings.js` sets `init_message` to a request to say hello world, and `narrate_behavior` makes the bot announce what it does ("Picking up item!"). Both must be off.

### Things that would end a life

- On a kick or a lost connection, the agent process exits (`src/agent/agent.js`).
- `src/process/agent_process.js` restarts it, but gives up for good if the process ran for less than 10 seconds. A short server restart is therefore enough to end a life. The character needs its own supervisor that keeps trying.

### What it lacks

- Memory is one text summary of about 4,000 characters (`src/agent/history.js`).
- The goal is one repeated prompt string (`src/agent/self_prompter.js`).
- Code that the model writes is saved but never loaded again (`src/agent/coder.js`).
- There is no skill for anvils, signs or item frames.
- `placeBlock` controls a block's direction only in cheat mode, so stairs in a roof come out wrong.
- It can follow a player, but not lead one.

### Seeing through walls

- Block searches cover 64 blocks in every direction with no visibility check (`src/agent/library/skills.js` and `world.js`).

### Worth reusing

- About 50 skills in `src/agent/library/skills.js`, and helpers in `world.js`.
- The camera in `src/agent/vision/camera.js`, which renders what the bot sees without a game client. Each one needs roughly 350 MB of memory.
- `tests/challenges/` has its own server harness and a forest benchmark. Read its README before you write a new test harness.
- In that benchmark, on hard, 20 bots died about 5 times in 10 minutes. That equals 36 deaths per bot per real day.

## Mineflayer 4.39.1

- Its tested versions include 1.21.11 and stop at 26.1.
- `bot.openAnvil`, `anvil.combine(item, name)` and `bot.updateSign` exist.
- `bot.canSeeBlock` exists. `bot.findBlocks` ignores visibility.
- `mineflayer-pathfinder` on npm is version 2.4.5 from 2023, although its repository was still active in November 2026.

## IDUN

From NTNU's page, with its model table dated 23 October 2026.

- The address is `https://llm.hpc.ntnu.no/v1`, in the OpenAI format. It can be reached only from NTNU's network or VPN.
- 10 parallel requests per key. The number can change with load.
- **`GLM-5.3-NVFP4-instant` reasons all the same** when asked for a long answer (24,000 to 32,000 tokens, 27 Dec 2026), and so does GLM-5.3 with `enable_thinking: false`. `reasoning_effort: "low"` does work: 84 characters of reasoning instead of 26,000.
- Models with a name ending in `-instant` have reasoning turned off. The main table lists none, so ask the API which models exist.
- NTNU does not store API calls, so this project has to.
- **IDUN answers an identical request from a cache.** On 26 December 2026 the same request sent five times took 3.0 s (GLM-5.3) or 9.3 s (Kimi-K2.6) the first time, then about 46 ms every time after, with identical token counts. Checked in `data/_measure/life.db`. Speed measurements must send a different request each call, and a replay test that repeats a request may get the old answer instead of a new sample.

## Minecraft 1.21.11

- Game rules have new names in this version, such as `players_sleeping_percentage` and `mob_griefing`.
- A sleeping percentage above 100 means that no number of sleepers can skip the night.
- With `mob_griefing` off, creepers do not destroy blocks, mobs do not pick up items, and villagers do not farm. Sheep still regrow their wool.
- Paper's anti-xray in mode 1 hides only ore that is fully enclosed. Ore open to a cave stays visible, and ore above the height limit is not hidden.

## Found in phase 02a (26 December 2026, in the `skills` world)

- **Leashes.** Mineflayer reads the leash packet (`attach_entity`) as if the animal rode the holder. In 1.21.11 a lead coming off is sent as holder `0`, not `-1`. `body/inhabitant/animals.js` reads the packet itself.
- **Recipes with choices.** minecraft-data keeps only the first choice of an ingredient list: red wool reads "red_dye and black_wool", though the game takes any wool. Wool, carpet and beds are fixed in `body/inhabitant/recipes.js`. Other recipes with choices may have the same problem.
- **Custom recipes.** Mineflayer and Mindcraft only know recipes from minecraft-data. A datapack recipe must also be added there, or the bot can never craft it.
- **Signs.** The server accepts sign text only while the sign's editor is open for that player: just after placing it, or after a click (`signOpen` event). Then `bot.updateSign` works.
- **Item frames.** `bot.placeEntity` cannot hang frames ("Unimplemented"). `bot.activateBlock(wall, face)` with a frame in hand does. The frame's item is metadata key `item`.
- **Windows.** When the bot closes a window itself, Mineflayer emits `windowClose` on the bot, not `close` on the window.
- **Waiting looks like being stuck.** Mindcraft's `unstuck` reflex fires after 20 s without moving while an action runs. A skill that waits on purpose pauses only that mode while it waits.
- **Mob griefing.** With it off, sheep cannot eat grass, so their wool never grows back. Paper has no setting for creeper damage alone; our plugin `server/plugin` clears the blocks from creeper explosions.
- **Datapack format** for 1.21.11 is 94.1 (`version.json` in the server jar); `pack.mcmeta` uses `min_format`/`max_format`.

## Found in phase 02b (26–27 December 2026, in the `skills` world)

- **Look before click.** Stairs, doors and gates take the direction the player looks. Mineflayer sends a new look on its next physics tick, so a click sent at once uses the old one. Wait 3 ticks; a block that still comes out wrong is broken and placed again (19/19 in two runs).
- **The camera** (prismarine-viewer) has models up to 1.21.4. It renders 1.21.11 worlds, but it draws stairs unreliably: a hip roof with all 134 stairs in place (checked over RCON) came out as scattered pieces. The critic then reports the roof missing. The block check against the world is the measure; the critic is advisory.
- **Closing the camera** with Mindcraft's `close()` destroys the GL context while three.js still frees buffers, and the error ends the process. `photograph` closes it without destroying the context.
- **The camera draws chunks in a worker.** Wait for `viewer.world.waitForChunksToRender()` before rendering, or a building across a chunk border comes out cut in half.
- **Photos from inside water** turn everything blue. `photograph` stands only on dry, open ground.
- **The build critic** (`GLM-5.3-Flash`) takes images (`npm run vision:check`). It names what it sees well ("a small oak cabin with a gabled roof", "a small grey stone brick tower with a crenellated top") but also counts what the picture cannot show, and calls a round tower made of blocks square.

## Found in phase 02c (27 December 2026)

- **What hurt it was unknown.** Of the health Halvor and Toto lost, the largest share had no known cause (about 38 points while collecting). The server does say: the `damage_event` packet names the kind of damage and who did it, and the names of the kinds come once in `registry_data` while joining.
- **Anti-xray hides ore only in chunks as they are sent.** Ore set with a command while the bot is near reaches it in the clear. The sight filter held in that case too (86 hidden ores in its data, 0 known).
- **`bot.findBlocks` reads whole chunk sections,** so even a search within 5 blocks takes about 30 ms. Reading those blocks one by one takes 0.8 ms.
- **Listing `bot.entities` is how all of Mindcraft finds creatures,** so one wrapped list covers it. Looking up by id must stay open, because Mineflayer handles packets that way.
- **The path finder dropped any height into water.** It expected water below a ledge, missed it, and fell 19 blocks (20 health to 4). Stepping off an edge and digging out its own floor both ask `Movements.getLandingBlock`, so `noLongDrops` in `body.js` limits it there to the usual 4 blocks.
- **A tunnel has to start on the ground.** On a treetop the prospect skill cut stairs into the tree and bridged the air with cobblestone (seen by the human). It now gets down to ground it can see first, and bridges a missing floor only under rock.
- **Closing leaks became building on a lake.** The prospect skill plugs water beside its tunnel with cobblestone. At a shore it did the same to the lake (seen by the human). It now plugs only with at least four blocks of rock or soil overhead, starts on ground with no open water within 4 blocks, and never tunnels at the surface.
- **Ore seen on a walk was only noticed on arrival.** The prospect skill now looks every second while it walks, and ends the walk there.
- **It explored its own staircase.** The prospect skill took stairs it had dug for a cave, and walked back to the start after every trip without a find, so it ran up and down (seen by the human). It now knows what it dug, stays where a trip ended unless it is in trouble, and does not light what is lit. What it dug is kept only while the program runs: after a restart it can take an old tunnel for a cave once more.
- **Mining meant diving.** The path finder takes a dive for an ordinary way down, and ore with water on every side counted as safe because no water runs out of it. The bot dug under water until its air was at 6 of 20 and the reflex pulled it up, again and again (seen by the human, repeated with `tools/water-test.js`). Mining ore or rock now runs inside `keepDry` (`body/inhabitant/dry.js`): no path takes the head under water, ore is mined only from a floor, and dry ore comes before ore under water. In the test the air stayed at 20 of 20 and nothing it mined was dug afloat. Ore on the bottom of deep water is left, after about 40 s of trying. Clay, kelp and the like are fetched as before.
- **It left veins half mined.** How many to take was fixed at first sight, when one or two blocks of a vein show (seen by the human). `collect` for ore without a count now follows the vein as it is uncovered, stepping up to the holes to look (`body/inhabitant/vein.js`). With a count it stops there, and the Planner is told how much of the vein is still in sight. Ore that touches a vein only by a covered corner stays unnoticed: it has not seen it. Check: `node tools/vein-test.js`.

## Found while watching the lives (27 December 2026, evening)

- **They could not hunt.** Mindcraft's automatic hunting is off, because hunting is a choice, but no skill let the Planner choose it. In 30 days Halvor and Toto got no meat, wool from sheep or feathers, whatever they planned. There is now `hunt`.
- **A search was a string of guesses.** Toto walked 34 times in one day to guessed places for a chicken, one model call each, with a look only on arrival. `search` walks one way with its eyes open.
- **Grass grows over dirt.** A dirt wall level with the lawn turned into grass, so the design never stood and Halvor rebuilt it 10 times in a day. The builder counts dirt and grass as the same block.
- **The rule against a second look let go by itself.** It compared the kinds of blocks and creatures in sight, which change every few seconds: 33 looks in a day, nearly all from one spot. It now holds until the light changes.
- **Their holes for the night were open.** Digging in block by block, they believed they were sealed when they were not, and were bitten (Halvor from 20 to 4 health in one night). The body could do it whole all along, but only as a reflex. There is now `shelter`.
