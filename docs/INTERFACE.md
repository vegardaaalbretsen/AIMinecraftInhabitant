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
| `quit` | none | Leaves the game. The process exits. |

The mind's link is attached only while a body is in the game: from the body's `spawned` event until its process exits. A request while no body is attached fails at once with `BodyGoneError`.

## Events from the body

Each event is `{type: 'event', kind, details, where}`. `where` is `{mc_day, mc_time, dimension, x, y, z}`. A heartbeat comes every 5 seconds: `{type: 'heartbeat', where, health, food, sleeping, skill}`.

| Event | When |
| --- | --- |
| `connected`, `spawned`, `disconnected`, `kicked` | The connection |
| `death`, `respawned` | It died, and came back. A death is reported twice: once on its own, once with the chat line that names the cause. |
| `slept`, `woke`, `phantom_seen` | Sleep and phantoms |
| `damaged` | It lost health. Hits within 2 seconds are summed. Details: amount, health, food, and what was close by. |
| `danger` | A hostile creature came into sight within 16 blocks. Each creature is reported at most once a minute. |
| `reflex_started`, `reflex_finished` | A reflex (`self_preservation`, `self_defense` or `unstuck`) took over. This includes digging in and walling itself in. `reflex_finished` carries what the reflex said, such as "Nothing to fight a creeper with, getting away!". The mind does not choose while a reflex runs, tells the Planner what the reflex did, and blocks an action a danger reflex cut off for 90 seconds, wherever it stands. |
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
| `look_around {}` | (ours) | Always. It turns full circle, so it sees what is on every side. |

## Fair play: only what it has seen

All block searches in Mindcraft go through `bot.findBlocks`. `body/inhabitant/known.js` wraps it, so a block only matches if the bot can see it now or saw it there before. Air is exempt, because looking for free space reveals nothing.

- A block counts as visible if one of its sides touches air or a see-through block, and a ray from the bot's eyes to its centre hits it first. This rule is strict: a block that is only partly visible may be missed.
- Creatures and players count only when they are in the line of sight (`perceive.js`).

## What it perceives

`perceive` answers with:

- `where`
- `health`, `food`, `saturation`, `oxygen`
- `is_day`, `raining`, `sleeping`, `in_water`, `on_ground`
- `roof`: the first solid block over its head, or `null`
- `light`, `biome`
- `held`, `armor`, `inventory`, `empty_slots`
- `blocks`: each block kind it knows within 24 blocks, with a count and the nearest one
- `entities`: creatures, players and dropped items in its line of sight within 32 blocks, nearest first, each marked `hostile` or not
