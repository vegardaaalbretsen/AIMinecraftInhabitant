// The Director's and the Planner's prompts.
//
// Rule 1: no goal, goal type, example goal or favourite thing may appear here. The prompts describe the situation
// and the shape of the answer, never what to want. tools/project.test.js scans this file for words that would
// hint at a goal. If a prompt seems to need an example, it does not: phases 03a and 03b give the character tastes.
import { FINISH_KINDS } from './finish.js';
import { MAX_PARTS } from './plan.js';

const finishVocabulary = () => Object.entries(FINISH_KINDS)
  .map(([k, v]) => `- ${k} {${Object.keys(v.args).join(', ')}}: ${v.says}`).join('\n');

/** A JSON schema the model must answer in. Every field is required; unused ones are null. */
const FINISH_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['kind', 'item', 'block', 'count', 'x', 'y', 'z', 'radius'],
  properties: {
    kind: { type: 'string', enum: Object.keys(FINISH_KINDS) },
    item: { type: ['string', 'null'] }, block: { type: ['string', 'null'] }, count: { type: ['number', 'null'] },
    x: { type: ['number', 'null'] }, y: { type: ['number', 'null'] }, z: { type: ['number', 'null'] }, radius: { type: ['number', 'null'] },
  },
};
export const DIRECTOR_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['keep_goal', 'goal', 'reason', 'keep_plan', 'do_again', 'keep_design', 'design', 'plan'],
  properties: {
    keep_goal: { type: 'boolean' },
    goal: { type: 'string' },
    reason: { type: 'string' },
    keep_plan: { type: 'boolean' },
    do_again: { type: 'array', items: { type: 'number' } },
    keep_design: { type: 'boolean' },
    design: {
      type: ['object', 'null'], additionalProperties: false, required: ['design_json', 'x', 'y', 'z', 'facing'],
      properties: { design_json: { type: 'string' }, x: { type: 'number' }, y: { type: 'number' }, z: { type: 'number' }, facing: { type: 'string', enum: ['north', 'south', 'east', 'west'] } },
    },
    plan: {
      type: 'array',
      items: { type: 'object', additionalProperties: false, required: ['what', 'finish'], properties: { what: { type: 'string' }, finish: FINISH_SCHEMA } },
    },
  },
};

export const PLANNER_SCHEMA = {
  type: 'object', additionalProperties: false,
  // The reason comes first: models fill the fields in order, and a reason written after the choice came out empty.
  required: ['why', 'step', 'skill', 'args_json', 'impossible'],
  properties: {
    why: { type: 'string', minLength: 3 },
    step: { type: 'string' },
    skill: { type: ['string', 'null'] },
    args_json: { type: 'string' },
    impossible: { type: ['string', 'null'] },
  },
};

/**
 * @param {{name:string, sheet:string, needs:object, perception:object, recent:object[], goal:object|null, plan:string, design:string|null, stores:string, trigger:string, home:object|null}} s
 */
export function directorMessages(s) {
  const system = `You are the part of ${s.name} that decides what ${s.name} wants. ${s.name} lives in a Minecraft survival world as an ordinary player, with no commands and no help.

You hold two things: a goal, and the plan that leads to it.

The goal is what ${s.name} wants, with the reason, in ${s.name}'s own words and from ${s.name}'s own nature. Any goal of any size is allowed. It stays until it is reached or ${s.name} no longer wants it.

The plan is everything that has to be done between how things stand now and the goal, in the order it has to be done. Think it through from the end: what must be there when the goal is reached, what that takes and how much of it, what has to be made or fetched first, and what ${s.name} already has or has already done. Count what the work really takes, all of it, not only its beginning. A plan may take many days. It is kept through nights, deaths and restarts, and ${s.name} carries on where it stopped.

Each part of the plan (at most ${MAX_PARTS}) is a whole piece of work, not a single action: somebody else works out the actions. Say in the part how much and where. Leave out what is done already. Each part has one finish test that the game can show, and that holds only when all of that part is done:
${finishVocabulary()}
Use exact Minecraft names for items and blocks, without the "minecraft:" prefix. Coordinates must be ones ${s.name} knows from what it perceives or from the events below. Set every field the kind does not use to null.

When the plan puts something up in the world, larger than a block or two, describe it in design: design_json is a JSON object whose kind is one of building, path, wall, fence, bridge, garden, room_underground; x y z is its front-left corner, with y the height of the ground there, and facing is where its front looks. You are then told what the description still leaves open, and what it takes on that spot, counted block by block, before the plan is settled. ${s.name}'s body clears the ground, lays the foundation and places every block of a design by itself once the materials are there, so no part is needed for walls or single blocks: the parts are about getting the materials, and one part ends with the design built. The building can begin before everything is there: each time as much is placed as is carried. A plan has one design at most; without one, set design to null.

How the world works: what ${s.name} carries is dropped when it dies. What lies in a chest stays there, and so does every block already placed. One slot holds 64 of most blocks, and there are 36 slots.

When you are asked again and the goal still holds, set keep_goal to true and repeat it. When the plan still holds too, set keep_plan to true, plan to [] and design to null: the work goes on with the first part that is not done. If a part that was done has to be done over, put its number in do_again; otherwise do_again is []. Change the plan when what has happened shows that it does not work. A new plan can go on with the design of the old one, also from far away: set keep_design to true and design to null, and what stands of it counts. Otherwise keep_design is false. Answer with JSON only.`;

  const user = `# Who ${s.name} is
${s.sheet.trim()}

# Why you are asked now
${s.trigger}

# Goal
${s.goal ? `${s.goal.goal}\nReason: ${s.goal.reason}` : 'No goal yet.'}

# The plan so far
${s.plan}
${s.design ? `\n# The design in the plan\n${s.design}\n` : ''}
# What lies in chests, as it last saw them
${s.stores}

# How ${s.name} feels (0 is fine, 1 is urgent)
${formatNeeds(s.needs)}

# What ${s.name} perceives now
${formatPerception(s.perception, s.home)}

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

You hold one action at a time. The goal has a plan, and you work on one part of it, the project. Pick the action that best moves the project forward from where ${s.name} stands now, or deals with something more pressing first. First write in why, in one or two sentences, why this action now. Then use only the skills listed, with arguments that match their types, written as a JSON object in args_json. Blocks and creatures must be ones ${s.name} perceives. To reach a place it has not seen, it may walk toward any coordinates in the direction it wants to go, as a player walks toward the horizon. Use item and block names without the "minecraft:" prefix. A step is a short phrase for the part of the project you are on; keep it the same while it still holds. Work in amounts that fit the project: when it takes many of something, get many at a time.

The body checks each action's needs before it starts and refuses actions that cannot run. Actions listed as blocked just failed here and will fail again until something changes; do not pick them.

${s.during ? `${s.name} is in the middle of an action now, and something has just happened. The action goes on while you think. To carry on with it, give the same skill with exactly the same arguments. Anything else stops it and takes its place.\n\n` : ''}If the project cannot be done from here, set skill to null, args_json to "{}", and say why in impossible. Otherwise set impossible to null. Answer with JSON only.`;

  const user = `# Who ${s.name} is
${s.sheet.trim()}

# Goal
${s.goal.goal}
Reason: ${s.goal.reason}

# The plan
${s.plan}
${s.design ? `\n# The design in the plan\n${s.design}\nTo work on it, choose build with the arguments {}: the design and its place are filled in. It clears, places what is carried, and stops when something runs out; what is placed cannot be lost any more, what is carried can.\n` : ''}
# What lies in chests, as it last saw them
${s.stores}

# Project: the part being worked on
${s.project.project}
Finished when: ${JSON.stringify(s.project.finish)}
Current step: ${s.step ?? 'none yet'}

# How ${s.name} feels (0 is fine, 1 is urgent)
${formatNeeds(s.needs)}

# What ${s.name} perceives now
${formatPerception(s.perception, s.home)}

${s.during ? `# Running now\n${s.during.skill} ${JSON.stringify(s.during.args)}, for ${s.during.seconds} s\n\n` : ''}# What ${s.name} felt in the last minute (oldest first)
${s.felt?.length ? s.felt.map((f) => `- ${f}`).join('\n') : 'Nothing out of the ordinary.'}

# Where ${s.name} died before
${formatDeaths(s.deaths)}

# Last actions and results (oldest first)
${s.results.length ? s.results.map(formatResult).join('\n') : 'None yet.'}

# Blocked here until something changes
${s.blocked.length ? s.blocked.map(formatBlocked).join('\n') : 'Nothing.'}

# Skills
${s.skills.map((k) => `- ${k.name} ${JSON.stringify(k.args)}: ${k.description}`).join('\n')}`;
  return [{ role: 'system', content: system }, { role: 'user', content: user }];
}

export function formatNeeds(n) {
  return Object.entries(n ?? {}).map(([k, v]) => `- ${k}: ${v.level} (${v.why})`).join('\n');
}

export function formatPerception(p, home) {
  const w = p.where ?? {};
  const blocks = Object.entries(p.blocks ?? {}).sort((a, b) => a[1].nearest.distance - b[1].nearest.distance).slice(0, 30)
    .map(([n, b]) => `${n} x${b.count} (nearest at ${b.nearest.x} ${b.nearest.y} ${b.nearest.z}, ${b.nearest.distance} away)`);
  const ents = (p.entities ?? []).slice(0, 12).map((e) => `${e.name}${e.called ? ` called "${e.called}"` : ''}${e.young ? ' (young)' : ''}${e.wool ? ` (${e.wool === 'sheared' ? 'sheared' : `${e.wool} wool`})` : ''}${e.lead ? ` (${e.lead})` : ''}${'holds' in e ? (e.holds ? ` holding ${e.holds}` : ' (empty)') : ''}${e.hostile ? ' (hostile)' : ''} at ${e.x} ${e.y} ${e.z}, ${e.distance} away`);
  const signs = (p.signs ?? []).slice(0, 8).map((s) => `at ${s.x} ${s.y} ${s.z}: ${s.lines.length ? `"${s.lines.join(' / ')}"` : 'blank'}`);
  const inv = Object.entries(p.inventory ?? {}).map(([k, v]) => `${k} x${v}`);
  return [
    `Position: ${w.x} ${w.y} ${w.z} in the ${w.dimension}. Day ${w.mc_day}, time ${w.mc_time} (${p.is_day ? 'day' : 'night'}${untilDark(w.mc_time)})${p.raining ? ', raining' : ''}.`,
    `Health ${p.health}/20, food ${p.food}/20${p.in_water ? ', in water' : ''}${p.sleeping ? ', asleep' : ''}${p.effects?.length ? `, under the effect of ${p.effects.join(', ')}` : ''}. ${p.walled_in ? 'It is closed in: solid blocks on every side and overhead, so nothing can reach it and it must dig to get out. ' : ''}${p.roof ? `A roof of ${p.roof.block} ${p.roof.height} blocks up.` : 'Open sky above.'} Biome: ${p.biome ?? 'unknown'}.`,
    home ? `Home: the bed at ${home.x} ${home.y} ${home.z}${w.x == null ? '' : `, ${Math.round(Math.hypot(w.x - home.x, w.y - home.y, w.z - home.z))} blocks away${walk(Math.hypot(w.x - home.x, w.z - home.z))}`}.` : 'No home yet.',
    `Holding: ${p.held ?? 'nothing'}. Inventory (${p.empty_slots} slots free): ${inv.length ? inv.join(', ') : 'empty'}.`,
    `Blocks in sight: ${blocks.length ? blocks.join('; ') : 'none'}.`,
    `Seen further away: ${Object.keys(p.far ?? {}).length ? Object.entries(p.far).map(([n, b]) => `${n} (at ${b.x} ${b.y} ${b.z}, ${b.distance} away)`).join('; ') : 'nothing new'}.`,
    `Creatures, players and things in sight: ${ents.length ? ents.join('; ') : 'none'}.`,
    ...(signs.length ? [`Signs it can read: ${signs.join('; ')}.`] : []),
  ].join('\n');
}

/** How long until the light changes. A Minecraft day is 20 minutes; hostile creatures come out from about 13000 to 23500. */
function untilDark(t) {
  if (t == null) return '';
  const minutes = (ticks) => Math.max(1, Math.round(ticks / 1200));
  return t < 13000 ? `, dark in about ${minutes(13000 - t)} minutes` : t < 23500 ? `, light again in about ${minutes(23500 - t)} minutes` : '';
}
/** A walk takes about a quarter of a second for each block. */
const walk = (blocks) => (blocks < 60 ? '' : `, about ${Math.max(1, Math.round(blocks / 4.3 / 60))} minutes on foot`);

function formatDeaths(lines) {
  if (!lines?.length) return 'Nowhere yet.';
  return `${lines.join('\n')}\nThings dropped on the ground vanish after five minutes with someone nearby; while nobody is near, that time stands still.`;
}

export function formatResult(r) {
  const by = r.reason === 'interrupted' && r.details?.by && !/^action:/.test(r.details.by)
    ? `; its ${String(r.details.by).replace(/^mode:/, '')} reflex took over${r.details.reflex_said ? ` and said: "${r.details.reflex_said.replace(/\s+/g, ' ')}"` : ''}` : '';
  return `- ${r.skill} ${JSON.stringify(r.args)}: ${r.ok ? 'finished' : `did not finish (${r.reason}${r.missing ? `: ${r.missing.join(', ')}` : ''}${by})`}`
    + `${Object.keys(r.gained ?? {}).length ? `, gained ${JSON.stringify(r.gained)}` : ''}${r.details?.placed ? `, placed ${r.details.placed} blocks` : ''}${r.details?.left_of_vein ? `, ${r.details.left_of_vein} more of the same vein in sight` : ''}${r.message && !r.ok ? `. Body: ${String(r.message).slice(-200).replace(/\s+/g, ' ')}` : ''}`;
}

export function formatBlocked(b) {
  if (b.reason === 'nothing_new') return `- ${b.skill}: it has just looked from here, and nothing in sight has changed since`;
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
