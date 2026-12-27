# Plan for a Minecraft AI inhabitant

> Copy of the live plan, taken on 26 December 2026. If the plan changes, export it again as Markdown and replace this file.

Dec 26, 2026 · @Aa Brothers

The goal is a Cogito demo of what an inhabitant with its own personality chose to do with its life. The plan is to fork Mindcraft for the body, build a new mind on top of it, and run both around the clock on a private Paper server. The hard parts are a body that can show personality, wanting things of its own, remembering truthfully, staying itself over time, and showing that its personality caused its choices.

Each claim carries a tag. [Certain] means read in a source or in source code, [Likely] means strong inference, and [Guessing] means a starting value to replace with a measurement.

## Decisions

| Question | Decision | Main reason |
| --- | --- | --- |
| Where it lives | Dedicated Paper server, Minecraft 1.21.11 | The world keeps running when you leave |
| Accounts | None for the AI: the server runs in offline mode, and visitors reach it only through a private tunnel | Three characters would otherwise need three paid accounts |
| Time | 72 Minecraft days per real day; beds do not skip the night, and it is free to stay up | It stays active for most of its life |
| Interface | Mineflayer, through a fork of Mindcraft | Runs without a game client, with about 50 ready skills. The expressive ones must be added |
| Hierarchy | One Director owns the goals and wakes on events; faster layers run beside it | A chain of model calls is too slow for the game |
| Goals | Any kind and any size, chosen by the character | The reason makes a goal personal, not the subject |
| Personality | We give a temperament; first impressions and events form its tastes | It must show in choices, not only in tone |
| Memory | Events, places, people and tastes kept apart | Places and promises must survive exactly |
| Proof | Replay its decisions with and without a taste, and with another character sheet | Comparing a few lives cannot separate character from luck |
| Learning | Failures are logged from the start; tested skills and remedies come after the demo | The gain is small, and the AI model itself never changes |
| AI models | IDUN, set up so models are easy to swap | The model list changes |
| Demo | Show what it did with its life, then why | The result lasts, while personality alone takes hours to show |

## What the IDUN key gives you

[Certain] The key is limited by parallelism, not by price. [NTNU’s LLM page](https://www.hpc.ntnu.no/idun/documentation/ai-coding-assistant-and-large-language-models-llms-on-idun/) allows 10 parallel requests per key and says that number can change with load.

| What NTNU states | What it means for the design |
| --- | --- |
| 10 parallel requests per key | One shared request queue with priorities, and one slot always kept for the Talker |
| Reachable from NTNU networks or VPN only | A computer elsewhere needs a tunnel at all times, and a dropped tunnel must not kill the bot |
| OpenAI-compatible endpoint | Most AI tools and libraries can connect to it directly |
| API calls are not stored | You keep your own logs, or you cannot debug its decisions |
| Model table dated 23 October 2026 | Swapping a model has to be easy |

### Which model does which job

[Guessing] This is a starting assignment from the published model list, not from measurements. Phase 0 replaces it with your own latency numbers.

| Role | First model to try | Reason |
| --- | --- | --- |
| Director and nightly reflection | Inferact/GLM-5.3-NVFP4 | Strongest reasoning setting. Time it in phase 0, because requests now wake the Director |
| Planner | zai-org/GLM-5.3-Flash | Called most often, so a fast variant |
| Talker | Qwen/Qwen3.8-27B-FP8 | Small model, and replies must feel immediate. It is served with medium reasoning, so look for an “-instant” variant, which has reasoning off |
| Skill writer | moonshotai/Kimi-K2.6 | Tool calling is listed, and it runs in the background. Needed only after the demo |
| Build critic | zai-org/GLM-5.3-Flash | Takes images, so it can judge a render of what was built |
| Memory search | Qwen/Qwen3-Embedding-8B | The embedding model in the main table |

## World and interface

### Run a dedicated server, not a LAN world

[Certain] A LAN world exists only while your own game has it open. An inhabitant with its own life needs a world that runs without you.

|  | LAN world | Dedicated Paper server |
| --- | --- | --- |
| Runs while you are away | No | Yes |
| Setup | One click in the game menu | One JAR file and a start command |
| Visiting, or adding more AIs | Only while you host | Any time |

- **Version:** pin Minecraft 1.21.11. It is on [Mineflayer’s](https://github.com/PrismarineJS/mineflayer) tested list and is the newest version [Mindcraft](https://github.com/mindcraft-bots/mindcraft) lists. Mineflayer 4.39.1 stops testing at 26.1, although 26.4 is out.
- **Java:** [Paper’s requirements](https://docs.papermc.io/paper/getting-started/) list Java 21 for 1.21.11.
- **Node.js:** use version 22. Mineflayer’s package requires 22 or newer, while Mindcraft’s README warns about 24 and up.
- **Settings:** a few server settings must be right before the first start. The appendix lists them.

### Accounts

[Certain] The AI does not need its own Minecraft account. In offline mode the server does not check accounts, so each bot joins under any name you choose. You visit with your own copy of the game.

- **Keep it private.** Nobody’s name is checked, so anyone who can reach the server could join as you, with your operator rights. A whitelist checks only names, so it does not stop that. The server therefore accepts connections only from the computer it runs on. From anywhere else, you visit through a private tunnel to that computer. This matters most on a shared network.
- **Choose the name and the mode once.** In offline mode a player’s identity is made from the name. A new name, or a later switch to online mode, turns the character into a new player with an empty inventory.
- **Give it a face.** Offline characters get a default skin. The [SkinsRestorer](https://modrinth.com/plugin/skinsrestorer) plugin gives each one its own.
- **When it would need an account:** only on an online-mode server, for example one that friends join over the internet. Each bot then needs its own paid account, because yours cannot be in the game twice.

### Decide how time runs

[Certain] The clock decides how long a life is and how much of it the character is awake for, so set it first.

|  | Beds skip the night | Long nights, asleep until dawn | Long nights, free to stay up |
| --- | --- | --- | --- |
| Minecraft days per real day | About 137 | 72 | 72 |
| Hours awake per real week | About 167 | About 88 | Up to 168 |
| Diary entries per real week | About 960 | 504 | 504 |
| How long 30 Minecraft days last | About 5 hours | 10 hours | 10 hours |

Choose the third. No number of sleepers can skip the night, but the character does not have to sleep through it. It can craft, mine, sort or decorate after dark. How it spends its nights is part of its personality.

[Certain] It still has to sleep now and then, because phantoms hunt players who have not slept for three Minecraft days. Phase 0 tests how little sleep is enough, and that the character gets up by itself at dawn.

In this plan, days, weeks and months of the character’s life are Minecraft time. Build phases are real time.

### World rules

[Guessing] These defaults decide what a loss costs, so settle them before phase 1.

| Rule | Default | Reason |
| --- | --- | --- |
| Difficulty | Normal | Hunger and danger matter, without the death rate of hard |
| Items on death | They drop, as in the normal game | A treasured pickaxe means more if it can be lost |
| Creeper damage | Off | Decided. One creeper could ruin a week of building. The same rule stops mobs from picking up items and villagers from farming |
| World border | 6,000 blocks across | The lives stay comparable, and world copies stay small |

### Where everything runs

- **During the lives:** use a computer on NTNU’s network if you can get one, and reach its server only through the private tunnel. [Likely] NTNU’s [VPN guide](https://i.ntnu.no/wiki/-/wiki/English/Install+VPN) shows a two-factor prompt at login, so a VPN that drops at night may stay down until you wake up. NTNU also documents an SSH route, which needs administrator rights and an open terminal.
- **During the demo:** copy the world to the demo laptop and run the server there. The guest from the audience plays on that laptop, and only the models need the network.
- **Capacity:** each life has its own server and its own bot. Measure memory and processor load in phase 0 before you promise three.

### Use Mineflayer, and reuse Mindcraft’s body

| Option | Strength | Weakness | Verdict |
| --- | --- | --- | --- |
| [Mineflayer](https://github.com/PrismarineJS/mineflayer) with [Mindcraft](https://github.com/mindcraft-bots/mindcraft) skills | No game client needed; reflexes run 20 times a second; last commit 14 December 2026 | No true eyesight, only rendered screenshots; navigation is good, not great | Choose this |
| [Numen](https://github.com/Dwinovo/minecraft-numen), a mod with a real player body | Clean action API that an outside AI can drive; last commit 25 December 2026 | Runs on Fabric or NeoForge, not on Paper, and must be on every client | Second choice |
| [AIBot](https://github.com/zoyluoblue/mc_aiplayer), a server-side Fabric mod | Goals have checkable finish tests | Fixed to Minecraft 1.21.3; its README says long navigation is unproven | Borrow its goal design |
| A client mod that drives a full copy of the game, with Baritone for navigation | Real client, so no protocol lag | Needs a second game client running all day | Skip |

[Certain] Mindcraft gives you a body but not the mind you described. In its code as of 14 December 2026:

- Long-term memory is one text summary of about 4,000 characters.
- The goal is a single prompt string that the bot repeats to itself.
- Code the model writes is saved to disk, but nothing loads it again later.

Keep its skills, reflexes and connection, and replace those three parts. Keep body and mind separate, so each can be tested alone. Moving to Numen would also mean leaving Paper, so treat it as a migration, not a quick swap.

### Add the skills that show personality

[Certain] Mindcraft covers survival, but not most of the acts this plan uses to show character. Mineflayer already supports anvils and signs, so those two are small additions.

| What the plan wants | What Mindcraft lacks | What to add |
| --- | --- | --- |
| A pickaxe with a name | Renaming at an anvil | A skill on top of Mineflayer’s anvil support |
| A labelled grave or place | Writing on signs | A skill on top of Mineflayer’s sign support |
| A worn-out tool on display | Item frames | A new skill |
| Named sheep | Name tags, which cannot be crafted in 1.21.11 | A small datapack with the recipe, or signs and dyed wool |
| A house in its own style | Control of block direction, so stair roofs come out wrong | Placement that respects direction, and the builder below |
| Guiding someone in the demo | Leading; it can only follow | Walk ahead, wait and look back |

[Likely] The builder takes a footprint, a roof shape, a palette and a degree of symmetry. The character chooses those, so its taste has something to control. Every block is checked against the design. Then a model that takes images looks at a render and says what is wrong. Mindcraft already has a camera for this.

### Finding ore without seeing through walls

[Certain] Mindcraft finds ore by searching 64 blocks in every direction, with no check that the character could see it. The plan forbids that, so mining needs work of its own:

1. **Hide it.** Turn on [Paper’s anti-xray](https://docs.papermc.io/paper/anti-xray), which hides ore that is fully enclosed. The appendix has the setting.
2. **Check it.** Test line of sight for ore that is open to a cave.
3. **Look for it.** Add a prospecting skill that explores caves, and digs a branch mine when there are none.

## Architecture

One agent owns the goal, as you wanted, but the layers run at the same time instead of waiting for each other.

```text
Director      decides what it wants and picks the next project
              large model, on events and once per Minecraft day
   | one project at a time, and how willing it is
Planner       turns the project into one action at a time, accepts small favours
              fast model, on events or about every 30 seconds
   | one action, which danger can interrupt
Skill runner  mine, craft, build, farm, travel, name and display things
              no AI model, seconds to minutes
Reflexes      eat, shield, flee, swim, get unstuck; they override the skill runner
              no AI model, instant
Body          Mineflayer on the Paper server, a normal player with its own name

Beside them, reading and writing the same shared state and memory:
Talker        chats, and passes requests on at once; fast model, when spoken to
Night shift   reflects and writes the diary; large model, from dusk on
Requests, deaths and finds in the shared state wake the Director or the Planner.
```

[Likely] A strict chain of command would freeze the body while a large model thinks. Two Minecraft papers reached the same design. [Project Sid](https://arxiv.org/html/2411.00114v1) runs memory, goals, speech and action as parallel modules. A [2025 planning paper](https://arxiv.org/html/2503.03505v2) splits planning and acting into two threads.

### Rules the design must keep

1. Only the Director changes goals and projects, and only the Planner chooses actions.
2. Events wake the Director: a request, a death, a finished or failed project, or a discovery. It also reviews its goals once per Minecraft day.
3. The Planner may accept small favours without asking: follow, lead, wait or hand something over. The Director sets how willing it is.
4. The Planner holds one next action at a time. A newer one replaces it, and danger can interrupt the current one.
5. Every skill knows what it needs, when it is finished and how to stop.
6. Success is judged from the game itself, never from a model’s opinion.
7. The Talker cannot act. It can say that it heard a request, but the answer comes from the Planner or the Director. It reports only what really happened, so the character cannot say one thing and do another.
8. Urgent model calls go first: the Talker, then the Planner, the Director and the night shift.
9. If IDUN stops answering, the character goes home, stays safe and does simple chores.

[Certain] Without rules 2 and 3, “come with me” could wait up to 20 minutes for the next daily decision.

[Guessing] Do not reserve slots per inhabitant. Assume a Planner call every 30 seconds that takes 3 to 10 seconds, and five large-model calls per Minecraft day that take 1 to 5 minutes. One inhabitant then keeps only 0.4 to 1.6 requests open on average. Three lives fit on one key, and the computer becomes the limit instead.

## How it decides what to do

[Likely] This is the most important part of the plan. The character chooses its own goals, of any kind and any size. We do not rank, approve or forbid them. [Project Sid’s](https://arxiv.org/html/2411.00114v1) authors name missing inner drives as a limit of their agents, so this needs real design work.

### Where a goal can come from

These are examples, not a list it picks from:

- **Liking something.** It might start a sheep farm just because it likes sheep.
- **Wanting to own something.** It might make a diamond pickaxe only to have one, and give it a name.
- **A larger plan.** It might keep sheep to make beds for the dragon fight.
- **Something that happened.** It might light up a swamp it once died in.
- **You.** It might want to outdo something you built.
- **Boredom.** It might walk in one direction to see what is there.

Progress, bosses and achievements are all allowed. They are just not a checklist it works through.

The two sheep farms show what matters. They look the same on the first day, but one may end as a field of named sheep and the other as a chest of beds. The reason makes the goal personal, not the subject.

### What makes a goal its own

[Likely] The main danger is a model that makes up “because I like it” afterwards. Three rules guard against that:

1. **The liking comes first.** Its tastes are recorded before they lead to a goal, and they last. A taste starts as a first impression, which needs no reason. After that, it changes only when logged events support the change. The model can propose a change, but not make one itself.
2. **The reason is written down when it chooses,** not when someone asks.
3. **The goal costs it something.** It spends time, materials or safety on it that it could have used elsewhere.

[Certain] These records show that the liking came first, not that it caused the choice. The replay tests under “Proving the personality is real” check the cause.

### Goals of different sizes

It can hold several goals at once: one it returns to for weeks, some it finishes in a day, and passing whims. It may finish, change, forget or abandon any of them. A half-built barn is part of its story, not a failure.

[Likely] A model asked a blank question tends to give the same safe answer, such as a cozy village. That goal is not banned. The choice just has to start from this character’s tastes and memories, never from a blank question. On the first day, its first impressions fill that gap.

### From goal to action

This is how the hierarchy breaks a goal down. The content is an example:

1. **Goal:** own a diamond pickaxe with a name. The Director decides this.
2. **Plan:** everything the goal takes, in order, each part with a test the game can answer. The Director writes it. It may last many days, and it outlives deaths and restarts.
3. **Project:** get ready for a trip deep underground. This is the part of the plan that is open now.
4. **Step:** have enough food and torches. The Planner works this out.
5. **Action:** walk to the chest and take the torches. The skill runner does this.

### What moves it from day to day

It has needs that rise and fall, such as safety, supplies, curiosity, pride in its work and company. They decide when it works on a goal, and when it stops to eat, repair something or visit you. How strongly it feels each one depends on the character.

### When it says no

It weighs your request against what it wants itself. It can accept, bargain or refuse with a reason. Small favours get an answer at once, and larger requests wake the Director. The one exception is a stop command, which always works.

## Personality

[Likely] Personality has to show in what it does, not only in how it talks. A character that exists only in the prompt speaks differently but plays the same.

### What we give it

We give it a short starting temperament and nothing about goals. The sketch covers how bold, patient, tidy and sociable it is, and how it speaks. It should also hold one contradiction, for example that it is lonely but bristles when you help.

### What it finds itself

Its lasting tastes, opinions, habits, grudges and goals come from living in the world. Examples are a favourite animal, a block it uses too much, a place it avoids or a name for a tool.

### Where its first tastes come from

[Certain] On the first day it has no tastes, and no events to build one from. Without a rule for this, it could never like sheep just because it likes sheep.

1. **A first impression.** When it meets something new, such as an animal, a block, a landscape or a kind of weather, it feels a small random pull towards it or away from it. Its temperament colours the pull, but no reason is needed.
2. **Recorded at once.** The impression is saved before any goal can use it.
3. **Then life takes over.** Events strengthen it, weaken it or turn it around.

[Guessing] Most first impressions should be faint, so that only a few grow into real tastes.

The pull belongs to the thing, not to the moment it is met. A character is therefore its sheet plus its first impressions, and two copies of the same character start with the same ones.

### How it can show

These are examples of what a trait could lead to, not behaviour to build in.

| If it is | You might see |
| --- | --- |
| Patient | It waits for the wood it wants instead of using what it has |
| Sentimental | It keeps a worn-out tool on display |
| Possessive | It names its things and notices when one is missing |
| Restless | It leaves one morning and comes back days later |

### Mood and change

Events move its mood, and time fades it. A bad mood makes it less patient and shorter in conversation.

Over months of its own time, its character can shift slowly. Every shift has to come from something that happened, and it should stay recognisable as the same character.

### Keeping the voice

[Likely] IDUN’s models are tuned to be polite assistants, and that will leak through. The [Generative Agents](https://ar5iv.labs.arxiv.org/html/2304.03442) authors blame the same kind of tuning for their characters’ stiff dialogue. The Talker therefore needs sample lines to imitate, and a check that catches flattery and offers of help.

## Proving the personality is real

[Certain] Different lives prove little on their own, because luck also separates them. If personality had no effect at all, A and B would still differ more than A and A′ half the time. So the evidence comes from replaying decisions, and the lives are what people see.

### Two replay tests

Both run without the game. Take about 30 real Director decisions from the log and replay each one many times.

| Test | What changes | What it shows |
| --- | --- | --- |
| Taste test | The taste is in memory, or it is removed | Whether the taste steers the choice |
| Sheet swap | The character has its own sheet, or the other character’s | Whether the character steers the choice |

Count how often the character picks the same goal with and without the change. If the difference is near zero, the taste or the sheet is decoration, and the Director has to use it differently. The appendix has the formula.

### When two goals count as the same

Goals are free text, so settle this rule before you look at any results. Default: two goals match if they aim at the same thing for the same kind of reason. The two sheep farms therefore count as different goals.

A model that cannot see which version wrote each goal does the matching, and you check a sample by hand.

[Guessing] With 20 replays for each version, the taste test takes 1,200 calls. At six calls at a time and 1 to 5 minutes each, that is 3 to 17 hours, so run it overnight. The sheet swap can reuse half of those replays and adds 600 calls.

### The lives

| Life | Character | World |
| --- | --- | --- |
| A | The first character | Its own copy of the same seed |
| B | A different character | Its own copy of the same seed |
| A′ | The same character as A | Its own copy of the same seed |

Compare how each one spent its time, which goals it chose, what it built with and where it lived. A′ shows honestly how much luck alone can change. [Likely] If the computer cannot carry three lives, cut A′ first, because the replay tests carry the evidence.

## Memory and learning

### What it remembers

Different kinds of memory are kept apart, because the contents of a chest and a shared joke need different handling.

| Memory | Holds | Recalled by |
| --- | --- | --- |
| Event log | Everything it did, suffered and heard, never edited | Time |
| Episodes | Short accounts of what happened, and how much they mattered | What the situation reminds it of |
| Places | Where things are, routes and dangers | Exact lookup |
| People | Facts, promises, trust and the last meeting | Name |
| Skills and remedies | What it can do, and what to try when something fails | Task |
| Self | Who it is, what it likes and what it wants | Always in mind |

[Likely] A summary must never be the only copy of a place, a count or a promise. Each fact also notes whether it was seen, told or guessed. [MineNPC-Task](https://arxiv.org/html/2601.05215v2), a study with eight experienced players, worked this way. Several of its players still wanted corrections to stick better between sessions.

### How it recalls

[Generative Agents](https://ar5iv.labs.arxiv.org/html/2304.03442) ranked memories by how recent, important and relevant they were. This plan adds one more: being near the place where it happened. [Guessing] Walking past an old grave can then bring back who is buried there.

### Nightly reflection

At dusk a large model starts reading the day’s events, writes a diary entry and notes a few insights. Each insight has to point to the events behind it. The same paper found agents embellishing their memories, so this check matters.

Reflection runs in the background, so the character carries on with its evening. What happens after dusk goes into the next entry. [Certain] A night lasts over nine minutes, which leaves room for a slow model.

A real week holds 504 diary entries, which is too many to weigh at every decision or to show an audience. Every seven days the entries are merged into one short chapter. Each chapter points back to its entries.

### How it learns

[Certain] The AI model itself does not change. What grows is its knowledge of the world, its skills and its list of remedies.

[Likely] Expect it to know its world far better over time, but to become only somewhat more skilled. In a [2026 study of agents that learn from experience](https://arxiv.org/html/2603.13131), the best setup reached 54.9% overall success, against 51.7% for the strongest rival. That is its best case. With an older GLM model as planner, the lead was 48.4% against 48.1%, and the study reports no significance test. The same study found that detailed notes on why something failed helped more than a plain pass or fail.

So most learning waits until after the demo. Step 1 runs from the start, together with one simple rule: do not repeat the same failed action in the same place.

1. **Record** why something failed, not only that it failed.
2. **Write** a remedy when the same failure returns, and a new skill when a series of actions works.
3. **Test** it away from the real world first.
4. **Keep** it only if it works repeatedly.

Testing is not optional. Removing the success check cost [Voyager](https://ar5iv.labs.arxiv.org/html/2305.16291) 73% of its discovered items. [Certain] Mindcraft’s README also warns that letting a model write its own programs is risky, so that part must be isolated from the rest of the computer.

## Living alongside you

[Likely] It will feel like an inhabitant because of what it does unasked, not because it chats well. These behaviours carry most of that:

- **It speaks first, but rarely.** Triggers are your return after a while, a finished project, danger nearby or a broken promise. Cap unprompted messages at a few per visit.
- **It hears only what is near.** Chat reaches it only from close by, and a private message acts as a letter from afar.
- **It keeps a trust score for you.** Only logged events move the score, so it can always explain why it is annoyed.
- **It tells you what you missed.** On your return it recalls two or three real events, taken from the log.
- **It keeps a daily rhythm.** It has habits for day and night, and sleeps when it needs to. Dusk also starts the night shift.

### Adding more inhabitants

Each one gets its own name, memory and temperament. They share no memory, so news travels only when they meet and talk. [Guessing] Three should fit on one key at full speed, so the computer is the limit, not IDUN.

## The demo

[Likely] Show what it did with its life, and let the audience work out who it is. Nobody can know beforehand what that will be, so the demo is planned around whatever is there.

If it spent its whole life on sheep, the demo is sheep. If it owns one pickaxe with a name and a room built for it, the demo is that pickaxe. [Likely] An odd but honest result says more about a personality than a monument we asked for.

[Certain] With the clock above, 72 Minecraft days pass in every real day. A week of running gives it a past of 504 days.

### One way to show it

1. **The place,** without any explanation.
2. **The reasons,** told through its own diary.
3. **The life,** as a time-lapse that includes what it gave up.
4. **The walk,** where it guides someone from the audience, who plays on the demo laptop, and answers questions live.
5. **The other lives,** which started in copies of the same world.

[Likely] The other lives are what people will remember, but they are an illustration, not proof. Point to differences that trace back to logged choices, and give the result of the replay tests in one sentence.

### What to save from day one

[Certain] You cannot film the past afterwards. These must run from the first minute of the final lives:

- A copy of the world for every Minecraft day, for the time-lapse and as a backup. Pause world saving during each copy, and use a backup tool that stores only what changed. At 260 MB a copy, the size Mindcraft’s benchmark world has, one life would otherwise fill about 130 GB a week.
- A record of what it made and why.
- The diary, one entry per night and one chapter every seven days.
- The full input to every Director decision, so that the replay tests can run.
- The goals it considered and dropped, because they are part of the story.

### When something breaks

- Record a full run the day before, and have it ready to play.
- Copy the world and the database just before you start, so you can restore both.
- Test the VPN from the room you will present in.
- Only the walk needs a live model. If IDUN is unreachable, play the recorded walk and keep the rest.

## Build phases

Build a thin version of everything first, then deepen one part at a time. Start a phase only when the previous one works. A brilliant Director on top of unreliable skills just fails in more interesting ways.

[Guessing] The numbers below are starting values.

| Phase | What it covers | Ready when |
| --- | --- | --- |
| 0. Prove the pieces | The computer, the clock, the world rules, a bot that joins, the event log and the IDUN connection | It stays connected for 24 hours untouched, gets up at dawn, and every model’s speed is measured |
| 1. Thin version of everything | About 10 skills, a simple Director and the Planner | It runs for 24 hours, every action traces back to a goal, and its death rate is measured |
| 2. Body | The expressive skills, the builder, prospecting and leading someone | It dies clearly less often than in phase 1, recovers from each death by itself, and finishes three different houses |
| 3. Mind | Director, memory, first impressions, tastes, temperament and mood together | An early taste test shows a clear effect, and it always wants something |
| 4. Talking | Chat, promises, refusals and explaining its choices | It answers 50 questions, and the log contradicts none of the answers |
| 5. Trial life | Three days with everything recorded | You could give the demo from it |
| 6. The final lives | A and B, plus A′ if the computer has room, one week each, side by side | A stranger can see that A and B wanted different things, and both replay tests are done |
| 7. Rehearsal | Camera, time-lapse and a backup recording | The whole demo runs with IDUN unplugged |
| 8. Learning, after the demo | Improving its skills from failures | It stops repeating old mistakes |

[Certain] Phase 2 has no fixed death limit, because a low one could block the project. Mindcraft’s forest benchmark counted about 5 deaths among 20 bots in 10 minutes, on hard. That rate equals 36 deaths per bot per real day. Normal difficulty and a home should lower it, and phase 1 shows by how much.

Director, memory and temperament share a phase because each needs the others. A Director without tastes or memories faces exactly the blank question this plan warns about.

If the computer struggles, cut A′ first. If time runs short, cut live talking, and make the walk a silent tour. What it made still tells the story.

[Certain] Phases 5 and 6 need ten days of running, however many people are building. The demo date therefore decides how much of phase 2 fits.

## Risks and open decisions

| Risk | Guard |
| --- | --- |
| The model uses skills wrongly. In [MineNPC-Task](https://arxiv.org/html/2601.05215v2), GPT-4o failed 71 of 216 subtasks. | Check every action before it runs |
| It cannot build what it wants. [Project Sid’s](https://arxiv.org/html/2411.00114v1) authors say missing vision and spatial reasoning limited building. | The builder and its image check, and let it scale a goal down |
| It invents reasons after the fact | First impressions, tastes and reasons are recorded before it acts |
| It fades into a polite assistant | Sample lines and a voice check |
| It repeats the same failing plan | The log blocks the same attempt in the same place, and it sets the goal aside for a while |
| It dies too often | Normal difficulty, a safe home, and a target based on your own measurements |
| The lives differ only by luck | The replay tests |
| Someone joins the server under your name | The server accepts connections only from its own computer |
| A false memory grows into a belief | Insights must point to real events |
| The VPN or IDUN goes down | Run on NTNU’s network if possible. It stays safe with simple chores until the connection returns |
| NTNU swaps out a model | Repeat phase 0 with a new one |

These choices are yours. The first three have no default, so settle them before phase 0.

- [ ] **Which computer stays on all day?** It must run up to three servers with their bots. One on NTNU’s network avoids the VPN.
- [ ] **When is the demo?** Count back at least ten days of running, plus the rehearsal.
- [ ] **How many people are building?** This and the date decide the schedule.
- [ ] **Which world rules apply?** Default: the table under “World rules”.
- [ ] **Do A and A′ share first impressions?** Default: yes, so they are the same character at birth.
- [ ] **Does its life go on while you are away?** Default: yes.
- [ ] **What does death mean?** Default: it respawns, remembers it and avoids the place for a while.
- [ ] **Can it see through walls?** Default: no. This costs a prospecting skill.
- [ ] **What temperament does it start with?** Default: a short sketch from you. Its tastes and goals are its own.
- [ ] **May you veto its goals?** Default: no. You can start a new life, but not edit this one.
- [ ] **How long is the demo?** Default: short and live, with a recording as backup.
- [ ] **Which language does it speak?** Default: whichever one you write in.

## Appendix: settings and formula

### Server settings

| Setting | Value | Reason |
| --- | --- | --- |
| Online mode | Off | The bots join without accounts |
| Server address | This computer only | Names are not checked, so nobody else may connect directly |
| Spawn protection | 0 | Once you are an operator, it would stop the bot from building near spawn |
| Allow flight | On | The server otherwise kicks players it thinks are flying |
| Pause when empty | 60 seconds, the default | A crashed bot freezes its world instead of missing part of its life |
| Players sleeping percentage | 101 | No number of sleepers can skip the night |
| Mob griefing | Off | Creepers do not destroy builds |
| Anti-xray | Mode 1, with a raised height limit | The recommended limit of 64 leaves higher ore visible |

### Replay test formula

```latex
\text{Effect} = P(g \mid s, x) - P(g \mid s, x')
```

Here s is the situation and g is the goal the character chose. In the taste test, x means the taste is in memory and x’ means it was removed. In the sheet swap, x is its own sheet and x’ is the other character’s.

## Sources

- [NTNU: LLM API service on IDUN](https://www.hpc.ntnu.no/idun/documentation/ai-coding-assistant-and-large-language-models-llms-on-idun/), model table dated 23 October 2026
- [NTNU: Install VPN](https://i.ntnu.no/wiki/-/wiki/English/Install+VPN)
- [PaperMC: Getting started](https://docs.papermc.io/paper/getting-started/) and [Anti-Xray](https://docs.papermc.io/paper/anti-xray)
- Minecraft Wiki: [Server.properties](https://minecraft.wiki/w/Server.properties), [Game rule](https://minecraft.wiki/w/Game_rule), [Bed](https://minecraft.wiki/w/Bed), [Name Tag](https://minecraft.wiki/w/Name_Tag)
- [SkinsRestorer](https://modrinth.com/plugin/skinsrestorer), skins on offline-mode servers
- [Mineflayer](https://github.com/PrismarineJS/mineflayer), package 4.39.1
- [Mindcraft](https://github.com/mindcraft-bots/mindcraft), source code and benchmark notes as of 14 December 2026
- [Numen](https://github.com/Dwinovo/minecraft-numen), [AIBot](https://github.com/zoyluoblue/mc_aiplayer): project READMEs and commit history
- [Voyager](https://ar5iv.labs.arxiv.org/html/2305.16291), 2023: goal picking and a growing skill library
- [Generative Agents](https://ar5iv.labs.arxiv.org/html/2304.03442), 2023: memory scoring and reflection
- [Project Sid](https://arxiv.org/html/2411.00114v1), 2024: parallel modules for Minecraft agents
- [Parallelized Planning-Acting](https://arxiv.org/html/2503.03505v2), 2025: one-slot buffer and interrupts
- [MineNPC-Task](https://arxiv.org/html/2601.05215v2), 2026: memory-aware agents tested with real players
- [arXiv 2603.13131](https://arxiv.org/html/2603.13131), 2026: learning from typed failure records
