# The interface between body and mind

The mind reaches the body only through this interface (rule 10). The body is a child process (`body/inhabitant/process.js`). The mind runs in the supervisor (`mind/life.js`) and talks to the body through a `BodyLink` (`mind/body_link.js`). In tests, a `FakeBody` (`mind/fake_body.js`) answers the same messages, so everything in `mind/` runs without Minecraft.

The code version of this page is the comment at the top of `body/inhabitant/interface.js`.

## Requests from the mind

Each request is `{type: 'request', id, name, args}`. The body answers with `{type: 'reply', id, ok, value}` or `{type: 'reply', id, ok: false, error}`.

| Request | Arguments | Answer |
| --- | --- | --- |
| `do_skill` | `{skill, args}` | A skill result, sent when the skill ends. A newer `do_skill` replaces a running one, which then ends with the reason `replaced`. |
| `stop` | none | Stops the running skill. The reflexes keep working. |
| `perceive` | none | What a player in its place could see right now (see below). |
| `skills` | none | Each skill's name, description, argument types and time limit. |
| `survey` | `{design, x, y, z, facing}` | Holds a design against its site and changes nothing: what is unclear in it, how many blocks stand, what it still takes, what is in the way. `loaded: false` when the site is too far away to see. |
| `room` | `{x, y, z}` | What stands round the bed there: roof, open sides, walls, door, what is inside and what outside. Only things it has seen are named. |
| `say` | `{text, to}` | Says a line to everybody near, or with `to` to one player alone. The body removes anything that would make it a command. |
| `unknown_names` | `{items, blocks}` | Which of these names the game does not have, each with names that come close. |
| `quit` | none | Leaves the game. The process exits. |

The mind's link is attached only while a body is in the game: from the body's `spawned` event until its process exits. A request while no body is attached fails at once with `BodyGoneError`.

## Events from the body

Each event is `{type: 'event', kind, details, where}`. `where` is `{mc_day, mc_time, dimension, x, y, z}`. A heartbeat comes every 5 seconds: `{type: 'heartbeat', where, health, food, sleeping, skill}`.

| Event | When |
| --- | --- |
| `connected`, `spawned`, `disconnected`, `kicked` | The connection |
| `death`, `respawned` | It died, and came back. A death is reported twice: once on its own, once with the chat line that names the cause. |
| `slept`, `woke`, `phantom_seen` | Sleep and phantoms |
| `damaged` | It lost health. Hits within 1 second are summed. Details: amount, health, food, what was close by, and what a player would feel: the `cause`, `by` whom and `from` which side. |
| `danger` | A hostile creature came into sight within 16 blocks. Each creature is reported at most once a minute. |
| `reflex_started`, `reflex_finished` | A reflex (`self_preservation`, `self_defense` or `unstuck`) took over. This includes digging in and walling itself in. `reflex_finished` carries what the reflex said, such as "Nothing to fight a creeper with, getting away!". The mind does not choose while a reflex runs, tells the Planner what the reflex did, and blocks an action a danger reflex cut off for 90 seconds, wherever it stands. |
| `heard` | Somebody spoke within 32 blocks, or sent it a private message from anywhere: `from`, `text`, `private`, `distance`, and what the speaker was `looking_at`. |
| `person_near`, `person_left` | Somebody came within 24 blocks and into sight, or has been out of reach for 20 seconds. |
| `mode_interrupted`, `reflex_gave_up`, `blocked_command` | As in phase 00 |

## The skill contract

Every skill in `body/inhabitant/skills.js` states:

- **args**: what it takes, with a type for each. Wrong arguments end with `bad_args`.
- **needs**: what must be true before it starts. If anything is missing, it does not start. It ends with `needs_missing` and a list of what is missing.
- **done**: how the game shows that it finished, read from the game state. Whatever Mindcraft's own function returned does not count.
- **timeout_s**: how long it may take. After that it is stopped, with the reason `timeout`.
- **retry_when**: what has to change before a refused action could get a different answer: `inventory`, `sight` (block kinds seen), `creatures`, `body` (health and food) or `time` (day or night). Where it stands and the day always count. The mind's no-repeat rule reads it, so digging a spot that is already empty stays blocked while it picks up drops.
- **stopping**: the same for every skill. It uses Mindcraft's interrupt, which every Mindcraft skill checks.

A skill result looks like this:

```js
{ ok, skill, args, reason?, missing?, message, gained, lost, ms, details? }
```

`reason` is always one of the words in `FAIL_REASONS`, never just "failed":

`unknown_skill`, `bad_args`, `needs_missing`, `not_found`, `unreachable`, `no_tool`, `interrupted`, `stopped`, `replaced`, `timeout`, `died`, `not_finished`, `error`

The mind adds one more, `body_gone`, when the body process ends in the middle of a skill.

| Skill | Wraps Mindcraft's | Finished when |
| --- | --- | --- |
| `go_to {x, y, z, distance?}` | `goToPosition` | It stands within `distance` of the place |
| `collect {block, count?}` | `collectBlock` | It carries `count` more of what the block drops |
| `dig {x, y, z}` | `breakBlockAt` | The spot is empty. Only a block it has seen. |
| `craft {item, count?}` | `craftRecipe` | It carries more of the item |
| `smelt {item, count?}` | `smeltItem` | It carries `count` fewer of the input |
| `place {block, x, y, z}` | `placeBlock` (never cheat mode) | That block is at that spot |
| `eat {food?}` | `consume` | It carries one fewer of that food |
| `sleep {}` | `goToBed` | It slept and is awake again |
| `store {item, count?}` | `putInChest` | It carries fewer of the item |
| `take {item, count?}` | `takeFromChest` | It carries more of the item |
| `defend {}` | `defendSelf` | No hostile creature is in sight within 9 blocks |
| `flee {distance?}` | `avoidEnemies` | No hostile creature is in sight within 12 blocks |
| `wait {seconds}` | (ours) | No hostile creature it can see within 16 blocks, unless it is walled in. It stands still for at most 60 s; ends early when something hostile comes or hurts it. |
| `look_around {}` | (ours) | Always. It turns full circle, so it sees what is on every side. |

Added in phase 02a. None is tied to a trait or a mood; the Planner just has more choices.

| Skill | Built on | Finished when |
| --- | --- | --- |
| `rename {item, name}` | `bot.openAnvil`, `anvil.rename`. Needs an anvil it has seen and the experience levels | It carries that item with that name |
| `write_sign {x, y, z, text}` | Places a sign it carries, or opens one standing there, then `bot.updateSign`. Up to 4 lines of 15 characters | The sign there shows that text |
| `display {item, x, y, z}` | Hangs a frame it carries on the side of the wall block nearest to it (or uses an empty one there), then puts the item in | A frame on that block holds the item |
| `take_down {x, y, z}` | Hits the frame at that spot, picks the item up | The frame is empty and it carries more |
| `name_animal {animal, name, called?}` | Uses a name tag that already carries the name (`rename` one first) | An animal of that kind with that name is in sight |
| `leash`, `unleash {animal, called?}` | Uses a lead on the animal, or on the animal or its post | It holds the lead / nobody does |
| `tie {x, y, z}` | Uses the fence post while leading animals | Each one it led is tied to a post |
| `bring {animal, called?, x, y, z}` | Leashes it, walks there, waits for it, lets go | The animal is free within 4 blocks of the spot |
| `feed {animal, called?, food?}`, `breed {animal, food?}` | Food from the hand; without food named, food that animal eats | It carries less of the food / a new young one is in sight |
| `shear {called?}`, `dye_animal {dye, called?}` | Shears or a dye on a sheep | It carries more wool / the sheep has that colour |
| `give {player, item, count?}` | Mindcraft's `giveToPlayer` | It carries fewer, and that player picked them up |
| `lead {player, x, y, z}` | Walks ahead; stops and looks back when they are more than 6 blocks behind; gives up (`wandered_off`) after 30 s beyond 24 | It is at the spot and they are within 6 blocks |
| `pick_up {item}` | Walks to an item lying on the ground that it can see | It carries more of it |
| `build {design, x, y, z, facing}` | Phase 02b builder (`body/inhabitant/build/`): compiles the design, clears and levels the site, lays the foundation, places every block the way it faces, with scaffolding, then checks and repairs. Reports `block_placed` for each block. Run again to carry on | Every block of the design is in place, the spots that must be empty are, and no scaffolding is left |
| `look_at {x, y, z, distance?, from_here?}` | Mindcraft's camera, from a dry open spot | The picture is saved in `data/<life>/photos` |
| `prospect {way?, direction?, y?, length?, minutes?}` | Phase 02c (`body/inhabitant/prospect.js`): walks into a cave it can see, else digs stairs down to `y` and a tunnel with side branches. Lights the way, turns back in time | It saw ore it had not seen before, or moved at least 8 blocks. `details` says what it found, why it ended and whether it is back at the entrance |
| `quarry {count, item?}` | `body/inhabitant/quarry.js`: stairs down into rock, the way in closed behind it, then a hall three wide and three high. Turns away from water and lava | It carries that many more of the item (cobblestone if left out) |
| `search {what, direction, distance?}` | `body/inhabitant/search.js`: walks one way over land and stops as soon as the creature, block or item is in sight, when night falls, or after 160 blocks | It saw one; `details.told` says where, or what it walked past |
| `shelter {}` | `body/inhabitant/shelter.js`: Mindcraft's `digIn` (until now only a reflex could use it), after digging the dirt it lacks. | Solid blocks on every side and overhead |
| `hunt {animal, called?}` | Mindcraft's `attackEntity` on one animal it can see, then picks up the drops. Leaves animals with a name tag alone unless asked by name | That animal died |
| `look_in {x, y, z}` | Opens a chest or barrel it has seen and closes it again | It saw inside |

Dyeing blocks (wool, carpet, glass, terracotta, concrete powder) uses `craft`. The name tag recipe comes from the world's datapack (`server/datapack`), and the body learns it from the same file.

### Events added in phase 02a

- `received {from, item, count}`: it picked up something a player just threw to it.
- `container_seen {block, x, y, z, when, contents}`: what a chest held when it opened (`when: 'opened'`) and when it closed. The mind compares the last close with the next open, so what it takes itself is not a loss.

The mind logs `loss_noticed {what, …, missing}` (`mind/possessions.js`) when a chest holds less than when it last closed it, a frame it saw holding something is empty, different or gone, or a named animal has not been in sight from its spot for a minute.

## Fair play: only what it has seen

`body/inhabitant/known.js` is the one place that answers "could a player have noticed this?".

- All block searches go through `bot.findBlocks`, which it wraps: a block only matches if the bot can see it now or saw it there before. Air is exempt, because looking for free space reveals nothing.
- Creatures and things are found by listing `bot.entities`, which it wraps too: the list holds only what is in sight now or was in the last 3 seconds, and the drops of blocks it broke itself. Players are listed, and the skills check sight for them.
- It glances at everything within 5 blocks three times a second, so it notices what it walks past.
- Notable blocks it has seen are kept in `data/<life>/known.json` over a restart.
- Limits: the path finder knows the terrain it walks through, and a block that vanished out of sight is forgotten at once.

- A block counts as visible if a look from the bot's eyes reaches one of its open sides. Leaves and solid blocks stop a look; glass, water and plants do not.
- Creatures and players count only when they are in the line of sight (`perceive.js`).

## What it perceives

`perceive` answers with:

- `where`
- `health`, `food`, `saturation`, `oxygen`
- `is_day`, `raining`, `sleeping`, `in_water`, `on_ground`
- `roof`: the first solid block over its head, or `null`
- `walled_in`: solid blocks on every side and overhead
- `effects`: such as Poison
- `light`, `biome`
- `held`, `armor`, `inventory`, `empty_slots`
- `blocks`: each block kind it knows within 24 blocks, with a count and the nearest one
- `entities`: creatures, players and dropped items in its line of sight within 32 blocks, nearest first, each marked `hostile` or not
  - with `called` for a name tag, `young`, `wool` (its colour, or `sheared`), `lead` (on its lead, tied to a post), and for item frames what they hold (`holds`)
- `signs`: the text of signs it can read, within 16 blocks
