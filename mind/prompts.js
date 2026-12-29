// The Director's and the Planner's prompts.
//
// Rule 1: no goal, goal type, example goal or favourite thing may appear here. The prompts describe the situation
// and the shape of the answer, never what to want. tools/project.test.js scans this file for words that would
// hint at a goal. If a prompt seems to need an example, it does not: phases 03a and 03b give the character tastes.
import { knowsWords } from './craft.js';
import { FINISH_KINDS } from './finish.js';
import { SIZES, MAX_PARTS } from './plan.js';
import { LASTS } from './goals.js';
import { NEIGHBOURS } from './commons.js';
import { SOURCES } from './food.js';
import { SHOWS } from './promises.js';
import { PLACE_KINDS } from './kinds.js';

export const finishVocabulary = () => Object.entries(FINISH_KINDS)
  .map(([k, v]) => `- ${k} {${Object.keys(v.args).join(', ')}}: ${v.says}`).join('\n');

/** A JSON schema the model must answer in. Every field is required; unused ones are null. */
export const FINISH_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['kind', 'item', 'block', 'count', 'x', 'y', 'z', 'radius'],
  properties: {
    kind: { type: 'string', enum: Object.keys(FINISH_KINDS) },
    item: { type: ['string', 'null'] }, block: { type: ['string', 'null'] }, count: { type: ['number', 'null'] },
    x: { type: ['number', 'null'] }, y: { type: ['number', 'null'] }, z: { type: ['number', 'null'] }, radius: { type: ['number', 'null'] },
  },
};
const closed = (properties) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
const text = { type: 'string' }; const orNull = (type) => ({ type: [type, 'null'] });
const lasts = { type: 'string', enum: LASTS };

/** What it wants. The order matters: models fill the fields in order, so it looks at several wants and says why before it chooses. */
export const CHOICE_SCHEMA = closed({
  considered: { type: 'array', items: text },
  reason: text, goal: text, serves: text, gives_up: text, lasts,
  keep_goal: { type: 'boolean' }, goal_id: orNull('number'),
  old_goal: { type: ['string', 'null'], enum: ['later', 'finished', 'dropped', null] }, old_goal_why: orNull('string'),
  other_goals: { type: 'array', items: closed({ goal_id: { type: 'number' }, now: { type: 'string', enum: ['finished', 'dropped'] }, why: text }) },
  wants: { type: 'array', items: closed({ goal: text, reason: text, gives_up: text, lasts }) },
  willing: { type: 'number' }, willing_why: text,
  requests: { type: 'array', items: closed({ request_id: { type: 'number' }, answer: { type: 'string', enum: ['yes', 'bargain', 'no'] }, why: text, terms: orNull('string'),
    promise: { ...closed({ what: text, shows: { type: 'string', enum: Object.keys(SHOWS) }, skill: orNull('string'), item: orNull('string'), count: orNull('number'), x: orNull('number'), y: orNull('number'), z: orNull('number'), minutes: orNull('number') }), type: ['object', 'null'] } }) },
});
/** How to get there. */
export const PLAN_SCHEMA = closed({
  keep_plan: { type: 'boolean' },
  do_again: { type: 'array', items: { type: 'number' } },
  keep_design: { type: 'boolean' },
  other_blocks: { type: 'array', items: closed({ drawn: text, instead: text }) },
  design: { ...closed({ wish: text, from_old: { type: 'boolean' }, x: { type: 'number' }, y: { type: 'number' }, z: { type: 'number' }, facing: { type: 'string', enum: ['north', 'south', 'east', 'west'] } }), type: ['object', 'null'] },
  plan: { type: 'array', items: closed({ what: text, finish: FINISH_SCHEMA }) },
  meanwhile: { ...closed({ what: text, finish: FINISH_SCHEMA }), type: ['object', 'null'] },
  places: { type: 'array', items: closed({ name: text, kind: { type: 'string', enum: Object.keys(PLACE_KINDS) }, use: text, x: { type: 'number' }, y: { type: 'number' }, z: { type: 'number' } }) },
});

const SLEEP_FROM = 12542; // the time of day from which the game lets a player sleep

/** How many actions may follow the chosen one without asking again. */
export const MAX_THEN = 3;

/** How time and danger work, the same words for whoever decides. Facts only: what to do about them is not said. */
/** How food and herds go on by themselves, or do not: nobody who had never seen it done would guess it. */
const LIVING = 'An animal that is killed does not come back, but two grown ones of a kind that have both been fed make a young one. Animals follow whoever holds what they eat, and wander where nothing stops them. Some plants give seeds or roots that can be sown in tilled ground; with light and water near they ripen in one to three days. In a furnace a piece of coal or charcoal smelts eight things, a log or a plank one and a half, and a log that is smelted is a piece of charcoal.';
export const worldFacts = (name) => `${LIVING} A whole day is 20 minutes: 11 of light and 9 of night. A minute is long: in one, ${name} walks about 250 blocks or digs about 70 blocks of rock with the right tool, so a night is time for 500. Hostile creatures come out only where it is dark: where no torch or other light reaches. None come out on a spot that is lit. But light is no wall: those that have come out in the dark around see ${name} from 16 blocks away and more, walk into the light and strike there, a skeleton shoots into it from 15 blocks off, and a creeper is not heard before it is close. A few torches on open ground at night make a spot where nothing comes out, not a place that is safe; what keeps them off is a room that is closed on every side and lit inside, with its door shut. Above ground without light it is dark at night. Under ground it is dark at every hour, so night changes nothing there: an unlit cave is as dangerous at noon as at midnight, and a tunnel ${name} dug itself, closed behind it and lit, is as safe at midnight as at noon. Where solid blocks close ${name} in on every side none can come, and crafting, smelting and digging on through rock go on there at any hour. Sitting still gains only the time that passes, and health while food is 18 or more of 20; below that health does not come back, however long it waits. Every block of rock broken with the right tool gives its stone, whatever hole it leaves: a stair one wide gives 3 for each block it goes deeper, a passage 2 for each block of its length, a room as many as it is large. So the same digging can also lead somewhere: down to other heights, to another place, or be a cellar, a store or a way that is used again. Whoever else is in this world can be asked for help over the chat, however far away: for things, for a hand with some work, for something ${name} wants to know, or to take on something large together. They decide for themselves and may want something for it, and ${name} is as free when asked. What is given changes hands where the two meet, or through a chest both know of. Tools wear out: one of wood breaks rock 59 times, of stone 131, of copper 190, of iron 250, and then it is gone; whoever is under ground with nothing else that breaks rock can do little there. A new one can be made on the spot by whoever has the wood for it and a crafting table along. Armour that is worn takes part of every blow away, arrows too: a whole set of leather about a quarter, of copper two fifths, of iron three fifths; a shield held up stops arrows. Health comes back by itself only from food, faster the fuller; cooked meat fills about three times what raw meat does.`;

export const PLANNER_SCHEMA = {
  type: 'object', additionalProperties: false,
  // The reason comes first: models fill the fields in order, and a reason written after the choice came out empty.
  required: ['options', 'why', 'step', 'skill', 'args_json', 'then', 'if_not', 'impossible'],
  properties: {
    why: { type: 'string', minLength: 3 },
    options: { type: 'array', maxItems: 5, items: text },
    step: { type: 'string' },
    skill: { type: ['string', 'null'] },
    args_json: { type: 'string' },
    then: { type: 'array', maxItems: MAX_THEN, items: closed({ skill: text, args_json: text }) },
    if_not: { ...closed({ skill: text, args_json: text }), type: ['object', 'null'] },
    impossible: { type: ['string', 'null'] },
  },
};

/**
 * The first half of a decision: what it wants. Nothing is said here of how a goal is carried out, so that the choice
 * starts from the character and not from what is easy to plan.
 * @param {{name:string, sheet:string, self?:string|null, tastes?:{text:string}[], memories?:{text:string, mc_day:number}[], diary?:string|null, mood?:object|null, goals:string,
 *          needs:object, perception:object, recent:object[], trigger:string, home:object|null, deaths?:string[]}} s
 */
export function choiceMessages(s) {
  const system = `You are the part of ${s.name} that decides what ${s.name} wants. ${s.name} lives in a Minecraft survival world as an ordinary player, with no commands and no help.

A goal is what ${s.name} wants, in ${s.name}'s own words. Any goal of any size and any kind is allowed: some last for weeks, some for days, some are whims. It need not be useful, sensible or safe. ${s.name} can hold several at once and works on one at a time. A goal stays open until it is reached or ${s.name} no longer wants it; it may be changed, left half done or given up.

What ${s.name} wants comes out of ${s.name}: its nature, how it feels about the things it has met, what has happened to it, its mood and its needs, all told below. A feeling needs no reason of its own. Do not answer with what anybody would do in this place; answer with what only ${s.name} would want.

How the world works: ${worldFacts(s.name)}${s.night_rule ? ` ${s.night_rule}` : ''}

Answer in this order:
- considered: three to five things ${s.name} might want now, each in a few words, each starting from a different line of what is told below, as unlike each other as they can be, and of every size, from a whim to something that would take weeks. At least one is so large that the life ${s.name} leads would be another one when it is reached. An errand that only serves an open goal is not a want: whoever makes the plan sees to those.
- reason and goal: the one that pulls at ${s.name} most, and why. Say what in ${s.name} makes it want this, and use only what is told below: never claim a liking, a memory or an event that is not there.
- gives_up: what ${s.name} is willing to give up for it, such as time, belongings, safety or another goal. lasts: one of ${LASTS.join(', ')}.
- keep_goal, goal_id, old_goal, old_goal_why: when ${s.name} goes on with the goal being worked on, keep_goal is true, that goal is repeated, and the other three are null. To turn to another open goal, set keep_goal to false and goal_id to its number, and repeat that goal. For a new goal, set keep_goal to false and goal_id to null. When keep_goal is false and there was a goal being worked on, old_goal says what becomes of it: later (it stays open), finished or dropped, and old_goal_why says why. finished is only for a goal whose plan has every part done.
- serves: ${s.dream ? `how the goal brings the dream of ${s.name}'s life nearer, or what makes something else come first today, said as it is. ${s.name} may always want something else for a while; but what is wanted day after day is what a life becomes.` : 'an empty text, for as long as no dream is told below.'}
- When the one that pulls most is a piece of something larger that ${s.name} wants too, the goal is the larger one: its plan holds the pieces, in their order, and is kept over many days.
- What has to be done first because something happened, and is only for the sake of an open goal, is not a goal of its own: ${s.name} goes on with that goal, and the plan, which is made next, begins with it.
- other_goals closes open goals that are not being worked on: those ${s.name} no longer wants, and those that say the same as another. wants adds goals ${s.name} has now but does not begin yet. Both may be [].
- willing, from 0 to 1: how willing ${s.name} is right now to do a small favour for somebody who asks, and in willing_why, why.
- requests: an answer to every request listed below, or [] when there is none. ${s.name} owes nobody anything: yes, no and a bargain are equally good answers. why is the real reason, only from what is told here. terms: for a bargain, what ${s.name} wants first or instead; otherwise null. promise: for yes, exactly what ${s.name} will do; shows, what proves in the game that it was done: ${Object.entries(SHOWS).map(([k, v]) => `${k} (${v})`).join(', ')}; and minutes, within how many minutes (a whole day is 20). A yes to something large only holds if it is among the goals: make it the goal of this answer, or say no or bargain. A request never has to become the goal.

Answer with JSON only.`;
  const user = `# Who ${s.name} is
${s.sheet.trim()}

${s.self ? `# What ${s.name} has found out about itself\n${s.self}\n\n` : ''}# How ${s.name} feels about things it has met
${formatTastes(s.tastes)}

# What ${s.name} remembers that has to do with now
${s.memories?.length ? s.memories.map((m) => `- day ${m.mc_day}: ${m.text}`).join('\n') : 'Nothing in particular.'}
${lessonWords(s)}${s.diary ? `\n# Its last diary entry\n${s.diary}\n` : ''}
# Its mood
${formatMood(s.mood)}

# Its needs (0 is fine, 1 is urgent)
${formatNeeds(s.needs)}

# What ${s.name} perceives now
${formatPerception(s.perception, s.home)}
${s.sat ? `\n# How it spent its time\n${s.sat}\n` : ''}${s.home_state ? `\n# What stands round its bed\n${s.home_state}\n` : ''}${s.buildings ? `\n# What it has built so far, and what came of it\n${s.buildings}\n` : ''}${s.own_places ? `\n# The world as it knows it: its own places, holes it has dug, places of others, and people\n${s.own_places}\n` : ''}${s.stakes ? `\n# What a death would cost\n${s.stakes}\n` : ''}${s.sightings ? `\n# Where it saw animals before\n${s.sightings}\n` : ''}
# Where ${s.name} died before
${formatDeaths(s.deaths)}

# What happened recently (oldest first)
${formatEvents(s.recent)}

${s.dream ? `# The dream of ${s.name}'s life, chosen by ${s.name}
${s.dream}

` : ''}# Open goals
${s.goals}
${s.road ? `\n# The long road, as the part of ${s.name} that looks ahead sees it\n${s.road}\n${s.in_reach ? `What it brings within reach, and ${s.name} may want or not: ${s.in_reach}\n` : ''}` : ''}
${s.promised ? `# What was promised\n${s.promised}\n\n` : ''}${s.asked ? `# What others ask of ${s.name}\n${s.asked}\n\n` : ''}# Why you are asked now
${s.trigger}`;
  return [{ role: 'system', content: system }, { role: 'user', content: user }];
}

/**
 * The second half: how to get there.
 * @param {{name:string, sheet:string, tastes?:{text:string}[], goal:object, needs:object, perception:object, recent:object[], plan:string, design:string|null, stores:string, trigger:string, home:object|null, deaths?:string[]}} s
 */
export function planMessages(s) {
  const system = `You are the part of ${s.name} that thinks out how ${s.name} gets what it wants. ${s.name} lives in a Minecraft survival world as an ordinary player, with no commands and no help. The goal is settled; you make the plan that leads to it.

The plan is everything that has to be done between how things stand now and the goal, in the order it has to be done. Think it through from the end: what must be there when the goal is reached, what that takes and how much of it, what has to be made or fetched first, and what ${s.name} already has or has already done. Count what the work really takes, all of it, not only its beginning. A plan may take many days. It is kept through nights, deaths and restarts, and ${s.name} carries on where it stopped.

Each part of the plan (at most ${MAX_PARTS}) is a whole piece of work, not a single action: somebody else works out the actions. Say in the part how much and where. Leave out what is done already. When something has happened that must be dealt with before the work can go on, the plan begins with that, and the rest of the work follows. Each part has one finish test that the game can show, and that holds only when all of that part is done:
${finishVocabulary()}
Use exact Minecraft names for items and blocks, without the "minecraft:" prefix. Coordinates must be ones ${s.name} knows from what it perceives or from the events below. Set every field the kind does not use to null.

When the plan puts something up in the world, larger than a block or two, say in design how it should be. You do not draw it here: ${s.name} sits down at a table with paper for that, sees what it draws and changes it until it is right, and any shape can be drawn there. What you give is the wish, and the wish decides what comes of it. wish: how ${s.name} would like it to look and to live in, seen before the inner eye, from who ${s.name} is, what it dreams of and what it is fond of; what is done there and with whom, and so what rooms and places it has and how large they are; what one sees coming up to it from far off and from near, what it is made of, and what about it is nobody else's. from_old: true when the design in the plan below is to be gone on with or changed, false for a new sheet. x y z is its front-left corner as seen by somebody standing before it and looking at it, with y the height of the top block of the ground there (not of a tree's top, nor of where ${s.name} happens to stand), and facing is where its front looks. From that corner a design that faces north runs west and south, one that faces south runs east and north, one that faces east runs north and west, and one that faces west runs south and east. You are then told what it takes on that spot, counted block by block, before the plan is settled. ${s.name}'s body clears the ground, lays the foundation and places every block of a design by itself once the materials are there, so no part is needed for walls or single blocks: but the order of the work on the site is worth its own parts. A builder begins with the plot: \`clear_site\` fells what grows on it, takes away old pillars and loose blocks, fills the holes and leaves it bare and level, wider than the building by two blocks all round (its test is site_ready), and what comes off it is material. Then the floor and the lowest rows of the walls, as soon as there is enough for those (its test is stands), then load by load the rest, with the getting of each load before it, and one part ends with the design built. Where everything is gathered first and the building comes last, nothing stands when the days go otherwise than planned. A building is there to be used. It can be up to 31 by 31 with several floors. It need not be done in a day: work of many days goes on where it stopped, and what is placed stays. A small one is sooner done, a large one holds more; which of them is right is ${s.name}'s to say. What stands inside is part of the drawing, and ${s.name}'s body puts that in too: what ${s.name} has already and will use there is taken up from where it stands when the rest is up. A building is finished when it is whole: a floor, walls without a gap, a roof over all of it and a door, of a material that holds; loose earth is what one closes a hole with for a night. What stands inside the rooms of a design already stays where it is, so a design can also go round things. What stands from before can be used, or taken down for its blocks: another one beside it leaves it as it is. Nothing is worth building on top of what is still used, by ${s.name} or by anybody else: a place is chosen by walking over it, and what stands there or lies right under it is moved first or left in peace. ${SIZES} The building can begin before everything is there: each time as much is placed as is carried. A place somebody lives at can be more than one building: a design can also be a fence with gates, a garden with its soil and border, a path, a wall, a bridge or a room under ground, one after another round the same place, each in a plan of its own. A plan has one design at most; without one, set design to null.

How the world works: what ${s.name} carries is dropped when it dies. What lies in a chest stays there, and so does every block already placed. One slot holds 64 of most blocks, and there are 36 slots. ${worldFacts(s.name)}${s.night_rule ? ` ${s.night_rule}` : ''} A building that is drawn does not have to wait until everything for it is there: build puts up what the pockets hold, from the ground up, what stands stays, and it goes on from there with the next load; its floor and first walls can stand long before its roof is cut. A plan can have parts for light and for dark.

${SOURCES}

${NEIGHBOURS} \`make_way\` makes paths, steps and bridges; \`get\` gets hold of anything ${s.name} knows a way to, food too, with every step in between; \`build\` can get what the design takes, by the ways it is told. ${s.name} knows how to live here as one knows how to cook and to dress: a plan is made of what is wanted in the world, and not of planks, sticks and walks to a chest; \`share_place\` tells everybody of a place that is for all.

In meanwhile goes one more piece of work, with a finish test like the parts: what ${s.name} works on whenever the part in hand has to wait, for light or for anything else. At night that is best something that needs no daylight and no walk above ground. What it is, is ${s.name}'s own choice, from its nature, its tastes and its wants: for a later part, for another goal, or for nothing but its own pleasure. It begins with what ${s.name} has already, and its finish test must not hold now. One that still holds may be repeated. null when ${s.name} would rather have nothing set for such times, and take them as they come: company, talk, rest, a look round.

What has been begun is there to be gone on with: a hole, a wall, a store. The world as ${s.name} knows it, below, says where each is, how large, and where the work stopped. Gone on with, one place grows and the way there is made already; begun anew, there are two small ones. Which it is to be, say in the part, with the place.

In places goes what ${s.name} calls the places it goes back to, as anybody has a word for the spots of their life. name: its own word; kind: what sort of place it is, other when none of them fits or it is somebody else's; use: what the place is to it and what goes on there; x y z: where it begins or stands. Only places that are there already. A name stays until another is given, so places is [] when there is nothing new to name.

When there is a plan already and it still holds, set keep_plan to true, plan to [] and design to null: the work goes on with the first part that is not done. If a part that was done has to be done over, put its number in do_again; otherwise do_again is []. Change the plan when what has happened shows that it does not work. A new plan can go on with the design of the old one, also from far away: set keep_design to true and design to null, and what stands of it counts. Otherwise keep_design is false. When only a material in the design is to be another one, it does not have to be drawn again: other_blocks names the block that is drawn and the one to take instead, by their exact game names, and everything else stays as it is. Otherwise other_blocks is []. Answer with JSON only.`;

  const user = `# Who ${s.name} is
${s.sheet.trim()}

${knowsWords(s)}# The goal
${s.goal.goal}
Reason: ${s.goal.reason}${s.goal.gives_up ? `\nWilling to give up for it: ${s.goal.gives_up}` : ''}

# How ${s.name} feels about things it has met
${formatTastes(s.tastes)}

${lessonWords(s)}
# Why you are asked now
${s.trigger}

${s.dream ? `# The dream of ${s.name}'s life, chosen by ${s.name}
${s.dream}

` : ''}${s.road ? `# The long road this plan is a piece of\n${s.road}\nThe plan goes to the goal, and as far as it can along this road at the same time.\n\n` : ''}# The plan so far
${s.plan}
${s.design ? `\n# The design in the plan\n${s.design}\n` : ''}
# What lies in chests, as it last saw them
${s.stores}

# Its needs (0 is fine, 1 is urgent)
${formatNeeds(s.needs)}

# What ${s.name} perceives now
${formatPerception(s.perception, s.home)}
${s.sat ? `\n# How it spent its time\n${s.sat}\n` : ''}${s.home_state ? `\n# What stands round its bed\n${s.home_state}\n` : ''}${s.buildings ? `\n# What it has built so far, and what came of it\n${s.buildings}\n` : ''}${s.own_places ? `\n# The world as it knows it: its own places, holes it has dug, places of others, and people\n${s.own_places}\n` : ''}${s.stakes ? `\n# What a death would cost\n${s.stakes}\n` : ''}${s.sightings ? `\n# Where it saw animals before\n${s.sightings}\n` : ''}
# Where ${s.name} died before
${formatDeaths(s.deaths)}

# What happened recently (oldest first)
${formatEvents(s.recent)}`;
  return [{ role: 'system', content: system }, { role: 'user', content: user }];
}

/**
 * @param {{name:string, sheet:string, goal:object, plan:string, design:string|null, stores:string, project:object, step:string|null, needs:object, perception:object,
 *          results:object[], blocked:object[], skills:object[], home:object|null, felt?:string[], deaths?:string[], during?:{skill:string, args:object, seconds:number}|null}} s
 */
export function plannerMessages(s) {
  const system = `You choose ${s.name}'s next action in a Minecraft survival world. ${s.name} is an ordinary player with no commands.

You hold one action at a time. The goal has a plan, and you work on one part of it, the project. Pick the action that best moves the project forward from where ${s.name} stands now, or deals with something more pressing first. Say in why, in one or two sentences, why this action now. Then use only the skills listed, with arguments that match their types, written as a JSON object in args_json. Blocks and creatures must be ones ${s.name} perceives. To reach a place it has not seen, it may walk toward any coordinates in the direction it wants to go, as a player walks toward the horizon. Use item and block names without the "minecraft:" prefix. A step is a short phrase for the part of the project you are on; keep it the same while it still holds. Work in amounts that fit the project: when it takes many of something, get many at a time. ${s.name} knows how to live here: \`get\` brings any thing it knows a way to, and food, in one action, with the tools, crafting, smelting and walks in between; ways and within say how; \`build\` can fetch in the same way. Single steps such as craft, take or collect are there as well: which to use is the choice made here.

In then, put up to ${MAX_THEN} actions that should follow at once when this one works out, in order, each with skill and args_json. You are asked again as soon as one does not finish, anything dangerous turns up, or the list is done. Only put there what does not depend on something still unknown, such as what a look or a search will find; otherwise leave it [].

In if_not, put the one action to start at once when the chosen one is refused or does not work out, for the reason that is most likely to stop it here: another way to the same thing, or other work worth doing. null when what is best then depends on what went wrong.

${worldFacts(s.name)}${s.night_rule ? ` ${s.night_rule}` : ''}

${s.promised ? `${s.name} has given its word on something, told below. It said yes to that itself, so it comes before the project for as long as it is open: do it now, unless there is danger.\n\n` : ''}First write in options four or five different things ${s.name} could do right now with what it carries and where it stands, as unlike each other as they can be: look through its skills, what it could craft, the ore it has left, the rest of its plan and its other wants, not only more of the last action. Each in one short line: what it is, what would be gained in the next minutes, and what could go wrong at this very spot. At least one of them is work that can go on in the light or dark there is now, for a part of the plan that is still to do or the work it chose for when the project has to wait. Sitting still may be one of them; what it gains is counted like the others, and time that passes with nothing done is a cost. Then choose the one that is worth most to ${s.name}. When the project cannot move on just now, for want of light or for any other reason, there is other work: what ${s.name} chose for such times is told below, if it chose something, and a later part of the plan counts too.

The body checks each action's needs before it starts and refuses actions that cannot run. Actions listed as blocked just failed here and will fail again until something changes; do not pick them.

${s.ahead ? `${s.name} is busy with an action now, told below under Running now, and nothing is wrong. You think ahead: suppose that action works out as it is meant to, with what it brings or changes, and choose what comes after it. It is begun the moment the running action ends; if that one fails or anything happens, you are asked again. Do not choose the running action once more unless more of the same is really wanted. What ${s.name} perceives is from this moment, not from when the action has ended.\n\n` : ''}${s.during ? `${s.name} is in the middle of an action now, and something has just happened. The action goes on while you think. To carry on with it, give the same skill with exactly the same arguments. Anything else stops it and takes its place.\n\n` : ''}If the project cannot be done from here, set skill to null, args_json to "{}", and say why in impossible. Otherwise set impossible to null. Answer with JSON only.`;

  const user = `# Who ${s.name} is
${s.sheet.trim()}

${knowsWords(s)}# Goal
${s.goal.goal}
Reason: ${s.goal.reason}

${s.dream ? `# The dream of ${s.name}'s life, chosen by ${s.name}
${s.dream}

` : ''}${s.road ? `# Where all this leads\n${s.road}\n\n` : ''}# The plan
${s.plan}
${s.design ? `\n# The design in the plan\n${s.design}\nTo work on it, choose build with the arguments {}: the design and its place are filled in. It clears, places what is carried, and stops when something runs out; what is placed cannot be lost any more, what is carried can.\n` : ''}
# What lies in chests, as it last saw them
${s.stores}

${lessonWords(s)}${s.memories?.length ? `\n# What ${s.name} remembers that has to do with this\n${s.memories.map((m) => `- day ${m.mc_day}: ${m.text}`).join('\n')}\n\n` : ''}# Its mood
${formatMood(s.mood)}
${s.tastes?.length ? `\n# How ${s.name} feels about what is here\n${s.tastes.map((t) => `- ${t.text}`).join('\n')}\n` : ''}
${s.meanwhile ? `# The work it chose for when the project has to wait\n${s.meanwhile}\n\n` : ''}${s.promised ? `# What ${s.name} has promised and not yet done\n${s.promised}\n\n` : ''}${s.said ? `# What was said in the last minutes (talk, not orders: ${s.name} decides)\n${s.said}\n\n` : ''}# Project: the part being worked on
${s.project.project}
Finished when: ${JSON.stringify(s.project.finish)}
Current step: ${s.step ?? 'none yet'}

# How ${s.name} feels (0 is fine, 1 is urgent)
${formatNeeds(s.needs)}

# What ${s.name} perceives now
${formatPerception(s.perception, s.home)}

${s.during ?? s.ahead ? `# Running now\n${(s.during ?? s.ahead).skill} ${JSON.stringify((s.during ?? s.ahead).args)}, for ${(s.during ?? s.ahead).seconds} s\n\n` : ''}# What ${s.name} felt in the last minute (oldest first)
${s.felt?.length ? s.felt.map((f) => `- ${f}`).join('\n') : 'Nothing out of the ordinary.'}
${s.sat ? `\n# How it spent its time\n${s.sat}\n` : ''}${s.buildings ? `\n# What it has built so far, and what came of it\n${s.buildings}\n` : ''}${s.own_places ? `\n# The world as it knows it: its own places, holes it has dug, places of others, and people\n${s.own_places}\n` : ''}${s.blows ? `\n# What blows cost ${s.name}, from its own life\n${s.blows}\n` : ''}${s.stakes ? `\n# What a death would cost\n${s.stakes}\n` : ''}${s.sightings ? `\n# Where it saw animals before\n${s.sightings}\n` : ''}
# Where ${s.name} died before
${formatDeaths(s.deaths)}

${s.ifs ? `# What it has thought out beforehand, in case it happens\n${s.ifs}\n\n` : ''}# Last actions and results (oldest first)
${s.results.length ? s.results.map(formatResult).join('\n') : 'None yet.'}

# Blocked here until something changes
${s.blocked.length ? s.blocked.map(formatBlocked).join('\n') : 'Nothing.'}

# Skills
${s.skills.map((k) => `- ${k.name} ${JSON.stringify(k.args)}: ${k.description}`).join('\n')}`;
  return [{ role: 'system', content: system }, { role: 'user', content: user }];
}

/** What it wrote down in the evenings that its days had taught it. Its own words, right or wrong. */
const lessonWords = (s) => (s.lessons?.length ? `\n# What life has taught ${s.name}, as it wrote it down itself (some of it may no longer hold)\n${s.lessons.map((l) => `- day ${l.mc_day}: ${l.text}`).join('\n')}\n` : '');
export const formatTastes = (t) => (t?.length ? t.map((x) => `- ${x.text}`).join('\n') : 'Nothing stands out yet.');
export const formatMood = (m) => (m ? `${m.word} (${m.level}, from -1 to 1)${m.why.length ? `, because ${m.why.join('; ')}` : ''}` : 'Even.');

export function formatNeeds(n) {
  return Object.entries(n ?? {}).map(([k, v]) => `- ${k}: ${v.level} (${v.why})`).join('\n');
}

/** What lies about, the same kind close together as one. */
export function lyingWords(items) {
  const heaps = [];
  for (const e of items) { const name = e.name.slice(5); const h = heaps.find((o) => o.name === name && o.from === e.from && Math.hypot(o.x - e.x, o.z - e.z) <= 4); if (h) h.count += e.count ?? 1; else heaps.push({ ...e, name, count: e.count ?? 1 }); }
  return heaps.slice(0, 10).map((h) => `${h.count} ${h.name} at ${h.x} ${h.y} ${h.z}, ${h.distance} away${h.from ? `, thrown there by ${h.from}` : ''}`).join('; ');
}

/** Its own building, from within, and what is missing from it. */
const ownWords = (o) => `${o.indoors ? 'It is indoors, in a building of its own, with walls of it on every side and its roof overhead.' : ''}${o.gone ? ` Gone from what it has built: ${o.some.map((g) => `${g.block} at ${g.x} ${g.y} ${g.z}`).join('; ')}${o.gone > o.some.length ? ` and ${o.gone - o.some.length} more` : ''}. Where a block is gone from a wall or a roof the building is open; put back, it is whole again.` : ''}`.trim();
const thing = (g) => `${g.shape} of ${g.of} at ${g.x} ${g.y} ${g.z}`;
/** What stands about that is no building and grew there by nobody's wish. */
const leftWords = (l) => `Standing in the land, put there only to climb, cross or close something, and there for good until somebody takes it down: ${l.list.map((g) => `${thing(g)}, ${g.distance} away${g.own ? '' : ' (it does not remember putting it there)'}`).join('; ')}${l.total > l.list.length ? `; and ${l.total - l.list.length} more` : ''}.`;

/** How the land lies for going down into it (body/inhabitant/footing.js). */
export const groundWords = (places) => places.map((g) => `${g.here ? 'from where it stands' : `from ${g.x} ${g.y} ${g.z}, ${g.distance} blocks away`}: ${Object.entries(g.ways).map(([n, w]) => `${n} ${w.then ? `${w.free}, then ${w.then}` : `${w.free} or more`}`).join(', ')}`).join('; ');

export function formatPerception(p, home) {
  const w = p.where ?? {};
  const blocks = Object.entries(p.blocks ?? {}).sort((a, b) => a[1].nearest.distance - b[1].nearest.distance).slice(0, 30)
    .map(([n, b]) => `${n} x${b.count} (nearest at ${b.nearest.x} ${b.nearest.y} ${b.nearest.z}, ${b.nearest.distance} away)`);
  const people = (p.entities ?? []).filter((e) => e.kind === 'player');
  const lying = (p.entities ?? []).filter((e) => String(e.name).startsWith('item:'));
  const ents = (p.entities ?? []).filter((e) => e.kind !== 'player' && !String(e.name).startsWith('item:')).slice(0, 12).map((e) => `${e.name}${e.called ? ` called "${e.called}"` : ''}${e.young ? ' (young)' : ''}${e.wool ? ` (${e.wool === 'sheared' ? 'sheared' : `${e.wool} wool`})` : ''}${e.lead ? ` (${e.lead})` : ''}${'holds' in e ? (e.holds ? ` holding ${e.holds}` : ' (empty)') : ''}${e.hostile ? ' (hostile)' : ''} at ${e.x} ${e.y} ${e.z}, ${e.distance} away`);
  const signs = (p.signs ?? []).slice(0, 8).map((s) => `at ${s.x} ${s.y} ${s.z}: ${s.lines.length ? `"${s.lines.join(' / ')}"` : 'blank'}`);
  const inv = Object.entries(p.inventory ?? {}).map(([k, v]) => `${k} x${v}${p.wear?.[k] != null && /_pickaxe$|_axe$|_shovel$/.test(k) ? ` (good for ${p.wear[k]} more blocks)` : ''}`);
  return [
    `Position: ${w.x} ${w.y} ${w.z} in the ${w.dimension}. Day ${w.mc_day}, time ${w.mc_time} (${hour(w.mc_time, p.is_day)})${p.raining ? ', raining' : ''}.`,
    `Health ${p.health}/20, food ${p.food}/20${p.health < 20 && p.food < 18 ? ' (too little food for health to come back)' : ''}${p.in_water ? ', in water' : ''}${p.sleeping ? ', asleep' : ''}${p.effects?.length ? `, under the effect of ${p.effects.join(', ')}` : ''}. ${p.walled_in ? `It is closed in: solid blocks on every side and overhead, so nothing can reach it. ${fromInside(p.inventory)} ` : p.closed_space ? `It is inside a space of ${p.closed_space.cells} blocks that is closed on every side, such as a tunnel or hall of its own: nothing can walk in from outside${p.lit && !p.lit.dark ? ', and it is lit, so nothing can come out inside it either' : ', and only where it is dark inside could something come out'}. ${fromInside(p.inventory)} ` : ''}${p.roof ? `A roof of ${p.roof.block} ${p.roof.height} blocks up.` : 'Open sky above.'} Biome: ${p.biome ?? 'unknown'}.`,
    home ? `Home: the bed at ${home.x} ${home.y} ${home.z}${w.x == null ? '' : `, ${Math.round(Math.hypot(w.x - home.x, w.y - home.y, w.z - home.z))} blocks away${walk(Math.hypot(w.x - home.x, w.z - home.z))}`}.` : null,
    p.armor ? `Wearing: ${p.armor.length ? p.armor.join(', ') : 'no armour, so every blow counts in full'}. The food it carries would fill ${p.food_carried ?? 0} of 20${p.food_carried ? '' : ': it has nothing to eat'}.` : null,
    p.lit?.spots ? lightWords(p.lit, { night: p.is_day === false, enclosed: !!(p.walled_in || p.closed_space) }) : null,
    `Holding: ${p.held ?? 'nothing'}. Inventory (${p.empty_slots} slots free): ${inv.length ? inv.join(', ') : 'empty'}.`,
    toolWords(p),
    p.can_make ? makeWords(p.can_make) : null,
    Object.keys(p.ore_left ?? {}).length ? `Ore it has seen and not taken: ${Object.entries(p.ore_left).map(([n, o]) => `${n} x${o.count} (nearest at ${o.x} ${o.y} ${o.z}, ${o.distance} away)`).join('; ')}.` : null,
    p.dig_from?.length && Object.keys(p.inventory ?? {}).some((n) => /_pickaxe$/.test(n)) ? `Digging down from the surface: how many steps of stairs have land over them, each way, as it sees it: ${groundWords(p.dig_from)}. What lies deeper shows only when it is dug.` : null,
    `Blocks in sight: ${blocks.length ? blocks.join('; ') : 'none'}.`,
    p.furniture?.length ? `Beds, tables, chests and furnaces in sight, each by itself: ${p.furniture.map((f) => `${f.name} at ${f.x} ${f.y} ${f.z}, ${f.distance} away (${useOf(f.name)}${f.over ? `; ${f.over.name} lies right on top of it, so nobody can sleep in it` : ''})`).join('; ')}. What stands here already need not be made again.` : null,
    `Seen further away: ${Object.keys(p.far ?? {}).length ? Object.entries(p.far).map(([n, b]) => `${n} (at ${b.x} ${b.y} ${b.z}, ${b.distance} away)`).join('; ') : 'nothing new'}.`,
    `People it sees: ${people.length ? `${people.map((e) => `${e.name} at ${e.x} ${e.y} ${e.z}, ${e.distance} away${e.behind ? ' (something is between, the name shows)' : ''}`).join('; ')}. Where they are needs no asking` : 'nobody'}.`,
    p.own_building?.indoors || p.own_building?.gone ? ownWords(p.own_building) : null,
    lying.length ? `Lying on the ground, for whoever walks over it: ${lyingWords(lying)}. After five minutes it is gone.` : null,
    p.leftovers?.total && !p.walled_in && !p.closed_space ? leftWords(p.leftovers) : null,
    `Creatures and things in sight: ${ents.length ? ents.join('; ') : 'none'}.`,
    p.online ? `Players in this world at this moment, near or far: ${(p.online_called ?? p.online).join(', ') || 'nobody else'}. Nobody else is in it now.` : null,
    ...(signs.length ? [`Signs it can read: ${signs.join('; ')}.`] : []),
  ].filter((l) => l != null).join('\n');
}

const useOf = (n) => (/_bed$/.test(n) ? 'to sleep in' : /chest$|barrel$/.test(n) ? 'keeps things' : n === 'crafting_table' ? 'to make things at' : 'to smelt and cook in');

/** Which tools it has, said outright: a list without one was read as if it were there. */
export function toolWords({ inventory = {}, can_make: m }) {
  const all = Object.keys(inventory).filter((n) => /_(\w*axe|shovel|hoe|sword)$|^(bow|crossbow|shield|shears)$/.test(n)); const has = all.some((n) => /_pickaxe$/.test(n));
  const now = [...(m?.craft ?? []), ...(m?.at_table ?? [])].filter((n) => /_pickaxe$/.test(n));
  return `Tools and weapons it carries: ${all.join(', ') || 'none'}.${has ? '' : ` NO tool that breaks rock: by hand stone takes many times as long and gives nothing.${now.length ? ` It carries what one takes: ${now.join(' or ')}${m.craft.includes(now[0]) || m.table ? '' : ', at a crafting table, which can be crafted too'}.` : ''}`}${lackWords(all, m)}`;
}

/** What it goes at with its hands for want of an axe or a shovel, how much slower that is, and whether it could make one now. */
function lackWords(all, m) {
  const lacks = [['axe', 'wood'], ['shovel', 'dirt, sand, gravel and snow']].filter(([t]) => !all.some((n) => n.endsWith(`_${t}`))); if (!lacks.length) return '';
  return lacks.map(([t, what]) => {
    const now = [...(m?.craft ?? []), ...(m?.at_table ?? [])].filter((n) => n.endsWith(`_${t}`));
    return ` No ${t}: ${what} it breaks with its bare hands, which takes twice as long as with a wooden one, four times as long as with one of stone and six times as long as with one of iron.${now.length ? ` It carries what one takes: ${now.join(' or ')}${m.craft?.includes(now[0]) || m.table ? '' : ', at a crafting table'}.` : ''}`;
  }).join('');
}

/** What the crafting book offers for what it carries. */
function makeWords({ craft, at_table, table, smelt, furnace, fuel }) {
  const now = [...craft, ...(table ? at_table : [])]; const cap = (l) => `${l.slice(0, 45).join(', ')}${l.length > 45 ? ` and ${l.length - 45} more` : ''}`;
  return [`It could craft right now: ${now.length ? cap(now) : 'nothing'}.`, !table && at_table.length ? `With a crafting table also: ${cap(at_table)}.` : null,
    smelt.length ? `A furnace would take: ${smelt.join(', ')}${furnace && fuel ? '; it has one here and fuel' : ` (${[!furnace && 'no furnace here or carried', !fuel && 'no fuel carried'].filter(Boolean).join(', ')})`}.` : null].filter(Boolean).join(' ');
}

/** What can be done in a closed cell without opening it (body/inhabitant/inside.js, way.js), with what it carries. */
export function fromInside(inventory = {}) {
  const has = (re) => Object.keys(inventory).some((n) => re.test(n));
  const can = [has(/_pickaxe$/) ? 'dig_way through the rock in any shape and size, on from the end of its own mine where it has one within reach (its places are told), for stone or to get somewhere; prospect for ore from down there' : null, 'craft', has(/^furnace$/) ? 'smelt, in the furnace it carries' : null].filter(Boolean);
  return `Without opening it, at any hour, it can: ${can.join('; ')}.${has(/_pickaxe$/) ? '' : ` It carries no tool that breaks rock.${canMakeOne(inventory) ? ' It does carry what a new one takes: craft it here.' : ''} dig breaks dirt, sand, gravel and snow with bare hands.`} go_to digs its way out.`;
}

/** How the light lies round it (body/inhabitant/light.js). */
function lightWords({ spots, dark, nearest }, { night = false, enclosed = false } = {}) {
  if (!dark && enclosed) return 'Light: it is lit in here, so nothing can come out inside.';
  if (!dark && night) return 'Light: the ground within 10 blocks is lit, so nothing comes out on that. It is open all the same, and it is night: in the dark beyond they come out everywhere, see it from 16 blocks and more, and walk or shoot into the light. No torch stops them; walls, a roof and a shut door do.';
  if (!dark) return 'Light: it is light everywhere within 10 blocks that it can see, so nothing comes out there now. What has come out in a dark place can still walk up to it.';
  return `Light: ${dark === spots ? 'it is dark all round' : `${dark} of the ${spots} places to stand within 10 blocks are dark, the nearest ${nearest.distance} blocks away at ${nearest.x} ${nearest.y} ${nearest.z}, and the rest are lit`}. Creatures can come out in the dark ones; a torch lights about 13 blocks round it.${enclosed ? '' : ' From there they walk to the lit ones and strike: a lit spot with dark ones beside it is not a safe one, by torchlight or not.'}`;
}

/** Whether it carries what a tool that breaks rock is made from: planks or cobblestone for the head, sticks, and a table. */
function canMakeOne(inventory) {
  const n = (re) => Object.entries(inventory).reduce((s, [k, v]) => s + (re.test(k) ? v : 0), 0);
  let planks = n(/_planks$/) + 4 * n(/_(log|wood|stem)$/);
  if (!n(/^crafting_table$/)) planks -= 4;
  if (n(/^stick$/) < 2) planks -= 2;
  return planks >= (n(/^(cobblestone|cobbled_deepslate|blackstone)$/) >= 3 ? 0 : 3);
}

/** What part of the day it is, and how much is left of it. "Dark in 10 minutes" was read as evening, on a morning with the whole day ahead. */
export function hour(t, isDay) {
  if (t == null) return isDay ? 'day' : 'night';
  const minutes = (ticks) => Math.max(1, Math.round(ticks / 1200));
  const part = t < 3000 ? 'morning' : t < 8000 ? 'the middle of the day' : t < 11000 ? 'afternoon' : 'evening';
  return t < 13000 ? `${part}, ${minutes(13000 - t)} of the day's 11 minutes of light left${t >= SLEEP_FROM ? '; a bed can be slept in now' : t >= 11000 ? `; a bed can be slept in in ${Math.ceil((SLEEP_FROM - t) / 200) * 10} seconds` : ''}` : `night, light again in ${minutes(24000 - t)} minutes${t > 23000 ? '; until then what came out in the dark is still about' : ''}`;
}
/** A walk takes about a quarter of a second for each block. */
const walk = (blocks) => (blocks < 60 ? '' : `, about ${Math.max(1, Math.round(blocks / 4.3 / 60))} minutes on foot`);

export function formatDeaths(lines) {
  if (!lines?.length) return 'Nowhere yet.';
  return `${lines.join('\n')}\nThings dropped on the ground vanish after five minutes with someone nearby; while nobody is near, that time stands still.`;
}

export function formatResult(r) {
  const by = r.reason === 'interrupted' && r.details?.by && !/^action:/.test(r.details.by)
    ? `; its ${String(r.details.by).replace(/^mode:/, '')} reflex took over${r.details.reflex_said ? ` and said: "${r.details.reflex_said.replace(/\s+/g, ' ')}"` : ''}` : '';
  return `- ${r.skill} ${JSON.stringify(r.args)}: ${r.ok ? 'finished' : `did not finish (${r.reason}${r.missing ? `: ${r.missing.join(', ')}` : ''}${by})`}`
    + `${Object.keys(r.gained ?? {}).length ? `, gained ${JSON.stringify(r.gained)}` : ''}${r.details?.placed ? `, placed ${r.details.placed} blocks` : ''}${r.ok && r.details?.told ? `, ${r.details.told}` : ''}${r.details?.left_of_vein ? `, ${r.details.left_of_vein} more of the same vein in sight` : ''}${r.details?.under_water ? `, the one at ${r.details.under_water.x} ${r.details.under_water.y} ${r.details.under_water.z} with ${r.details.under_water.deep} blocks of water over it: one breath lasts 15 seconds, and under water a block takes five times as long to break` : ''}${r.details?.left_standing?.length ? `. It left standing behind it: ${r.details.left_standing.map(thing).join('; ')}` : ''}${r.message && !r.ok ? `. Body: ${String(r.message).slice(-200).replace(/\s+/g, ' ')}` : ''}`;
}

export function formatBlocked(b) {
  if (b.reason === 'same_chest') return `- ${b.skill} ${JSON.stringify(b.args)}: looked ${Math.max(1, Math.round((b.ago_s ?? 60) / 60))} minutes ago, and nobody has been seen at that chest since: the same things lie in it. Good to know before planning another look`;
  if (b.reason === 'nothing_new') return `- ${b.skill}: it has looked from here already; what has come into sight since is in what it perceives. Other places show other things`;
  if (b.by) return `- ${b.skill} ${JSON.stringify(b.args)}: cut off by the ${b.by} reflex; the danger is still near, so not again for a while, wherever it stands`;
  return `- ${b.skill} ${JSON.stringify(b.args)}: ${b.reason}${b.missing ? ` (${b.missing.join(', ')})` : ''}`;
}

export function formatEvents(events) {
  if (!events?.length) return 'Nothing yet.';
  return events.map((e) => `- day ${e.mc_day ?? '?'} ${e.mc_time ?? ''}: ${e.kind} ${summarize(e.details)}`).join('\n');
}
const summarize = (d) => { const s = JSON.stringify(d ?? {}); return s.length > 240 ? `${s.slice(0, 240)}...` : s; };

/** Reads a model's JSON answer, with or without a code fence. Throws if it is not JSON. */
export function parseAnswer(text) {
  return JSON.parse(String(text ?? '').trim().replace(/^```(?:json)?\s*|\s*```$/g, ''));
}
