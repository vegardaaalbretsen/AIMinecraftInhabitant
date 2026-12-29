// The Strategist: how it gets where it wants to be. It thinks while the body works, looks further than anybody else in
// this mind, and owns the plan. The Director says what is wanted, the Planner starts actions; neither is done here.
//
// It keeps a road: a few large stages over many days, each with what it opens up and a test the game can answer. Every
// few minutes it looks over the road, the plan and what may go wrong, and when the plan no longer fits it makes a new one.
//
// Rule 1: nothing here says what to want or where a road should lead.
import { NEIGHBOURS } from './commons.js';
import { SOURCES } from './food.js';
import { checkFinish, cleanFinish, evaluateFinish, OF_A_DESIGN } from './finish.js';
import { FINISH_SCHEMA, finishVocabulary, worldFacts, formatPerception, formatEvents, formatDeaths } from './prompts.js';

export const MAX_STAGES = 7; const LEAST_STAGES = 2; const MAX_IFS = 4;
const closed = (properties) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
const text = { type: 'string' };

export const STRATEGY_SCHEMA = closed({
  stands: text, undoes: text,
  keep_road: { type: 'boolean' },
  road: { type: 'array', items: closed({ what: text, opens: text, days: { type: 'number' }, finish: FINISH_SCHEMA }) },
  in_reach: { type: ['string', 'null'] },
  plan_fits: { type: 'boolean' }, plan_problem: { type: ['string', 'null'] },
  if_so: { type: 'array', items: closed({ when: text, then: text }) },
});

/** @param {any} s what the Director and the plan are told too, with `facts`: its life so far, counted */
export function strategyMessages(s) {
  const system = `You are the part of ${s.name} that looks far ahead. ${s.name} lives in a Minecraft survival world as an ordinary player, with no commands and no help. While you think, ${s.name} goes on working: nobody waits for you. Another part decides what ${s.name} wants, and another picks each action. You see to it that all the work adds up to something.

A life goes on for hundreds of days. Whoever only does the next errand has after sixty days what it had after six. So look at the whole of it: what has been built up that lasts, what is lost again and again, and what has to be in place before the large things ${s.name} wants become possible, and the ones it could want after those.

How the world works: ${worldFacts(s.name)}${s.night_rule ? ` ${s.night_rule}` : ''}

${SOURCES}

${NEIGHBOURS}

Answer in this order:
- stands: how ${s.name} really stands today, in two or three sentences: what it has that lasts, and how far that is from what it wants. Only from what is told below, counted and not flattered.
- undoes: what has undone its work most often so far, with the numbers told below, and what would stop that.
- keep_road: true when there is a road below and it still holds; then road is []. Change a road when a stage has turned out wrong, when everything on it is done, or when what ${s.name} wants has changed; not to put it in other words.
- road: ${LEAST_STAGES} to ${MAX_STAGES} stages from here ${s.dream ? `towards the dream of ${s.name}'s life, told below: it is what the road is for, and the last stage comes as near to it as can be seen from here;` : `to the largest thing ${s.name} wants, and well past it:`} the first stages mend what is weak now, the later ones are what all that was for, and the last lies some fifty days ahead or more. Each is large, a matter of days and not of minutes, and leaves something that stays when ${s.name} dies. Each makes the next one possible, or much easier. It serves all the open goals together where that can be done, and it takes away what undoes the work before more is built on top of it. what: what is there when the stage is done, how much and where. opens: what can be done then that cannot be done now. days: about how many Minecraft days. finish: a test the game can answer:
${finishVocabulary()}
  When a stage holds several things, test the one that comes last or is hardest to get.
  built, stands, site_ready and materials_ready belong to a single design and cannot be used here. Set every field the kind does not use to null. Use exact Minecraft names without the "minecraft:" prefix, and only places told below.
- in_reach: something larger than anything ${s.name} wants yet, that this road brings within reach, in one sentence that also says which line of its own life, its nature or what it has found out about itself it grows from. Another person who stood in the same place with the same things would want something else. It is for the part that decides what it wants, which is free to pass it by. null when nothing comes to mind.
- plan_fits and plan_problem: hold the plan it works on now against what is told below. plan_fits is false only when something in it is not so, cannot work, or works against the road: it counts on things ${s.name} no longer has, leaves out something without which it must fail, or spends days on what leads nowhere. Then plan_problem says exactly what, with the numbers, and the plan is made anew. Otherwise plan_fits is true and plan_problem null. A plan that is only slower than another fits: changing it costs what has been begun.
- if_so: up to ${MAX_IFS} things that may well happen in the work ahead, from what has happened before: when, a thing ${s.name} can see or notice, and then, what is best done at that moment and why. Things that anybody would do by themselves are left out.

Answer with JSON only.`;
  const user = `# Who ${s.name} is
${s.sheet.trim()}
${s.self ? `\n# What ${s.name} has found out about itself\n${s.self}\n` : ''}
# Its life so far, counted
${s.facts}

${s.dream ? `# The dream of ${s.name}'s life, chosen by ${s.name}\n${s.dream}\n\n` : ''}# All it wants, the open goals
${s.goals}
${s.lessons?.length ? `\n# What life has taught ${s.name}, as it wrote it down itself (some of it may no longer hold)\n${s.lessons.map((l) => `- day ${l.mc_day}: ${l.text}`).join('\n')}\n` : ''}
# The road so far
${s.road ?? 'There is none yet.'}

# The plan it works on now
${s.plan}
${s.design ? `\n# The design in the plan\n${s.design}\n` : ''}
# What lies in chests, as it last saw them
${s.stores}
${s.sat ? `\n# How it spent its time\n${s.sat}\n` : ''}${s.home_state ? `\n# What stands round its bed\n${s.home_state}\n` : ''}${s.buildings ? `\n# What it has built so far, and what came of it\n${s.buildings}\n` : ''}${s.own_places ? `\n# The world as it knows it: its own places, holes it has dug, places of others, and people\n${s.own_places}\n` : ''}${s.stakes ? `\n# What a death would cost\n${s.stakes}\n` : ''}
# Where ${s.name} died before
${formatDeaths(s.deaths)}

# What ${s.name} perceives now
${formatPerception(s.perception, s.home)}

# What happened recently (oldest first)
${formatEvents(s.recent)}`;
  return [{ role: 'system', content: system }, { role: 'user', content: user }];
}

/** What is wrong with an answer, or null. @param {any} a @param {any} before the strategy it had */
export function checkStrategy(a, before) {
  if (!a?.stands?.trim()) return 'stands is empty';
  if (a.keep_road && !before?.road?.length) return 'keep_road is true, but there is no road yet';
  if (!a.keep_road) {
    if (!Array.isArray(a.road) || a.road.length < LEAST_STAGES || a.road.length > MAX_STAGES) return `the road needs ${LEAST_STAGES} to ${MAX_STAGES} stages`;
    for (const [i, s] of a.road.entries()) {
      if (!s?.what?.trim() || !s.opens?.trim()) return `stage ${i + 1} does not say what is there when it is done, or what it opens`;
      const bad = checkFinish(s.finish) ?? (OF_A_DESIGN.includes(s.finish.kind) ? `${s.finish.kind} belongs to a single design and cannot be used for a stage` : null);
      if (bad) return `stage ${i + 1}: ${bad}`;
    }
  }
  if (a.plan_fits === false && !a.plan_problem?.trim()) return 'plan_fits is false, but plan_problem does not say why';
  return null;
}

/** The strategy that follows from an answer: the old road with what is done of it, or the new one. */
export function strategyFrom(a, before, p, known) {
  const road = a.keep_road ? before.road : a.road.map((s) => ({ what: s.what.trim(), opens: s.opens.trim(), days: s.days, finish: cleanFinish(s.finish), done: false }));
  return { stands: a.stands.trim(), undoes: String(a.undoes ?? '').trim(), kept: !!a.keep_road,
    road: road.map((s) => ({ ...s, done: s.done || evaluateFinish(s.finish, p, known).done })), in_reach: a.in_reach?.trim() || null,
    plan_problem: a.plan_fits === false ? a.plan_problem.trim() : null, if_so: (a.if_so ?? []).filter((x) => x?.when?.trim() && x.then?.trim()).slice(0, MAX_IFS) };
}

/** The road as the other parts read it. @param {any} st @param {any} p @param {any} known */
export function describeRoad(st, p, known) {
  if (!st?.road?.length) return null;
  let current = false;
  const lines = st.road.map((s, i) => {
    const now = evaluateFinish(s.finish, p, known); const done = s.done || now.done; const here = !done && !current; if (here) current = true;
    return `${i + 1}. ${s.what} (about ${s.days} days)\n   It opens: ${s.opens}\n   ${done ? 'DONE' : `${here ? 'THE STAGE IT IS AT' : 'later'}: ${now.evidence}`}`;
  });
  return [`How it stands: ${st.stands}`, st.undoes ? `What keeps undoing its work: ${st.undoes}` : '', ...lines].filter(Boolean).join('\n');
}

/** What it has thought out beforehand, for whoever acts. */
export const describeIfs = (st) => (st?.if_so?.length ? st.if_so.map((x) => `- When ${x.when.replace(/^when /i, '')}: ${x.then}`).join('\n') : null);
