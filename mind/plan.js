// The plan: what has to be done to reach the goal, and how much of it is done. It sits between the goal and the
// project: goal -> plan -> project (the part being worked on) -> step -> action.
//
// Only the Strategist writes or changes it (rule 3). Code keeps the list, checks each part against the game, and moves
// on to the next open part in the Director's own order. A plan outlives nights, deaths and restarts: it is an event,
// and what is done is read back from the events that followed it.
import { checkFinish, cleanFinish, evaluateFinish, OF_A_DESIGN } from './finish.js';
import { mended } from './drawing.js';

export const MAX_PARTS = 12;

/** Returns what is wrong with a plan's parts, or null. @param {any} parts @param {boolean} hasDesign */
export function checkParts(parts, hasDesign) {
  if (!Array.isArray(parts) || !parts.length) return 'the plan has no parts';
  if (parts.length > MAX_PARTS) return `the plan has ${parts.length} parts; at most ${MAX_PARTS}, so make each a larger piece of work`;
  for (const [i, p] of parts.entries()) {
    if (!p?.what?.trim()) return `part ${i + 1} does not say what is to be done`;
    const bad = checkFinish(p.finish);
    if (bad) return `part ${i + 1}: ${bad}`;
    if (p.finish.kind === 'built' && !hasDesign) return `part ${i + 1} ends when the design is built, but there is no design; describe it in design`;
  }
  const lone = hasDesign ? null : parts.find((p) => OF_A_DESIGN.includes(p.finish.kind));
  if (lone) return `a part ends with ${lone.finish.kind}, which is held against a design, but there is no design`;
  if (hasDesign && !parts.some((p) => p.finish.kind === 'built')) return 'there is a design, but no part of the plan ends with it built';
  return null;
}

/**
 * A building of which nothing is to be seen before everything for it is gathered, or null. Every one of 42 plans was laid
 * so, each upset began it afresh, and in five days not one block of a wall was set. A question, asked once: the order is
 * its owner's.
 */
export function gathersFirst(parts, survey, name = 'it') {
  if (!survey || (survey.loaded && survey.right > survey.total / 20)) return null;
  const site = parts.findIndex((p) => !p.done && ['site_ready', 'stands', 'built'].includes(p.finish.kind));
  if (site < 0 || parts[site].finish.kind !== 'built' || parts.slice(0, site).filter((p) => !p.done).length < 2) return null;
  const y = survey.yard;
  return `by this plan nothing is to be seen on the site before part ${site + 1}: everything is gathered first, and whatever upsets the days before that leaves ${name} with nothing standing. A builder begins with the plot${y ? ` (here ${y.above} blocks stand on it and ${y.holes} blocks of hole are in it)` : ''}: what comes off it, wood, earth and stone, is already material, and a place that is bare and level is the first thing one sees of a home. site_ready is the test for that part, and stands for a first piece of the building, a floor or the lowest rows of its walls, as soon as there is enough for them`;
}

export const cleanParts = (parts) => parts.map((p) => ({ what: p.what.trim(), finish: cleanFinish(p.finish) }));

/** The first part that is not done, or -1. */
export const nextOpen = (plan) => plan?.parts.findIndex((p) => !p.done) ?? -1;

/**
 * Puts a plan together again from the log: its event, and the events since that finished or reopened a part.
 * @param {{id:number, details:any}} set @param {{kind:string, details:any}[]} later oldest first
 */
export function planFrom(set, later = []) {
  const d = set.details;
  const plan = { id: set.id, goal_id: d.goal_id, design: d.design?.design ? { ...d.design, design: mended(d.design.design) } : d.design ?? null, wish: d.wish ?? null, meanwhile: d.meanwhile ?? null, parts: d.parts.map((p) => ({ ...p, done: null })) };
  for (const e of later) {
    if (e.details?.plan_id !== plan.id) continue;
    if (e.kind === 'project_finished' || e.kind === 'plan_part_done') { if (plan.parts[e.details.part]) plan.parts[e.details.part].done = { evidence: e.details.evidence }; }
    if (e.kind === 'plan_kept' && e.details.meanwhile) plan.meanwhile = e.details.meanwhile;
    if (e.kind === 'plan_kept') for (const i of e.details.do_again ?? []) if (plan.parts[i]) plan.parts[i].done = null;
  }
  return plan;
}

/** The plan as its owner reads it: each part, whether it is done, and how it stands now. */
export function describePlan(plan, current, p, known) {
  if (!plan) return 'No plan yet.';
  const lines = plan.parts.map((part, i) => {
    const now = evaluateFinish(part.finish, p, known).evidence;
    const state = part.done ? `DONE (${part.done.evidence})${/item$/.test(part.finish.kind) ? `; now it ${now}` : ''}` : i === current ? `WORKING ON IT: ${now}` : `to do: ${now}`;
    return `${i + 1}. ${part.what}\n   ${state}`;
  });
  return lines.join('\n');
}

/** The work it chose for when the part in hand has to wait, with how far it is. */
export function describeMeanwhile(m, p, known) {
  if (!m) return null;
  const now = evaluateFinish(m.finish, p, known);
  return `${m.what}\n   ${now.done ? 'DONE' : 'to do'}: ${now.evidence}`;
}

const list = (o) => Object.entries(o ?? {}).map(([k, v]) => `${v} ${k}`).join(', ');

const thing = (t) => `${t.block} at ${t.x} ${t.y} ${t.z}`;
/** Which ground a design covers, and which of its own things close by it leaves outside. */
function lieOf(s, things) {
  const c = s.covers; if (!c) return '';
  const off = (v, [a, b]) => (v < a ? v - a : v > b ? v - b : 0);
  const out = !s.rooms ? [] : things.map((t) => ({ t, dx: off(t.x, c.x), dy: off(t.y, c.y), dz: off(t.z, c.z) })).filter(({ dx, dy, dz }) => (dx || dy || dz) && Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz)) <= 12);
  const way = ({ dx, dy, dz }) => [dx && `${Math.abs(dx)} ${dx > 0 ? 'east' : 'west'}`, dz && `${Math.abs(dz)} ${dz > 0 ? 'south' : 'north'}`, dy && `${Math.abs(dy)} ${dy > 0 ? 'above' : 'below'}`].filter(Boolean).join(' and ');
  return `It covers x ${c.x[0]} to ${c.x[1]} and z ${c.z[0]} to ${c.z[1]}, its outer walls included.${out.length ? ` OUTSIDE it stand: ${out.map((o) => `${thing(o.t)} (${way(o)} of it)`).join(', ')}.` : ''}`;
}

/** What is wrong with the height of a site, or null: said as it is, with what it would take at the height of the ground. */
export function liftWords(s) {
  const l = s?.lift; if (!l) return null; const o = l.at_level;
  return `${l.by > 0 ? `Its floor, at y ${l.level + l.by}, would hang ${l.by} blocks above the ground, which lies at y ${l.level} there${l.trees ? `: what seemed ground is the top of trees, which stand on ${l.trees} of its columns and can be felled` : ''}` : `Its floor, at y ${l.level + l.by}, would lie ${-l.by} blocks deep in the ground, whose top is at y ${l.level} there`}.${o ? ` With y ${l.level} instead, ${o.fill} blocks of ground to fill in and ${o.clear} to clear away; as it is, ${s.fill} to fill in and ${l.clear} to clear.` : ''}`;
}

/** What somebody has put on that place already, and where there is room, or null. @param {(t:any)=>boolean} [own] whether a thing is its own */
export function groundWords(s, own = null) {
  const t = s?.stands; if (!t || (!t.things.length && t.count < 4 && !t.others)) return null; const e = s.elsewhere; const o = t.others;
  const things = t.things.map((x) => `${thing(x)}${own ? (own(x) ? ' (put there by itself)' : ' (somebody else put it there)') : ''}`).join(', ');
  return [t.things.length ? `UNDER ITS FLOOR stand ${things}: built over, nobody gets to them any more, not to what lies in a chest and not into a bed. They have to be taken up first and set where they are wanted, and what is somebody else's is for them to say.` : '',
    t.count > 3 ? `${t.count} blocks somebody has built with stand on or right under that place and are no part of this design (${Object.entries(t.built).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, n]) => `${n} ${k}`).join(', ')}): it would stand upon the remains of something else.` : '',
    o ? `SOMEBODY ELSE'S BUILDING stands there: ${o.count} blocks on this plot (two blocks of room round it counted in) are part of one it did not put up itself${o.in_way ? `, ${o.in_way} of them right where this design has its blocks and rooms` : ''}, which reaches from x ${o.x.join(' to ')}, y ${o.y.join(' to ')}, z ${o.z.join(' to ')}. ${o.in_way ? 'Clearing leaves those standing, and building is not begun over them unless their owner has said yes to that. Two buildings need ground of their own, or their owners can settle it between them.' : 'None of them stands where this design has its blocks or rooms: the two can stand side by side as they are drawn, and nothing of either has to come down.'}` : '',
    e?.length ? `Ground for the same outline with nothing on it that anybody has put there, its corner at ${e.map((g) => `${g.x} ${g.y} ${g.z} (${g.away} blocks from there, ${g.uneven ? `uneven by ${g.uneven}` : 'level'}${g.trees ? `, ${g.trees} trees to fell` : ', no trees'})`).join('; or ')}.` : e ? 'Within 40 blocks it has seen no level ground for that outline with nothing on it.' : ''].filter(Boolean).join(' ');
}

/** What a building of a size gives and takes, counted from drawings: hardly anybody guesses it. */
export const SIZES = 'What size means, counted on plain buildings with one floor and a flat roof, outside measures: 7 by 5 leaves 15 blocks of floor inside, for about 130 blocks, and a bed, two chests, a table and a furnace fill 6 of them: one can turn round in it, and no more. 9 by 7 leaves 35, for about 210 blocks; 11 by 9 leaves 63, for about 300; 15 by 11 leaves 117, for about 470; 21 by 15 leaves 247, for about 840. So a building with four times the room takes little more than twice the blocks. One digs about 70 blocks of rock in a minute, and 36 slots carry over 2000. A building can also be made larger later, a wing or a floor at a time, if there is free ground beside it.';

const ROOMY = 40; // blocks of floor left free: below that, somebody who is to live there is asked whether that is enough
/** Asked once of a building somebody is to sleep in, before it is begun: is there room in it for the life that is to go on there? No limit, a question. */
export function roomWords(s, name = 'it') {
  const sp = s?.space; if (!sp || s.right > s.total / 4 || !(s.contents ?? []).some((c) => /_bed$/.test(c.block))) return null; const left = sp.floor - (sp.taken ?? 0); if (left >= ROOMY) return null;
  return `before this is begun: with what is to stand in it, ${left} blocks of floor are left free, in all its rooms together. Walk through a whole day in it, and then through one a season from now: everything ${name} will own by then and where it is put, what is worked on indoors, who comes by and where they sit and sleep, what one sees standing in the middle of it. It takes ${s.total} blocks; one with four times that room takes little more than twice as many, and can be built in turns, the first part lived in while the rest grows. If it is too small for that life, set keep_design to false and wish again, with from_old true or on a new sheet, and say in the wish how many blocks wide and deep it is and which rooms it has. If it is as large as ${name} wants it to be, answer as before`;
}

/** When all that is missing is something that stands in the building: told, for one owned all of it in pieces and waited days for the last. */
function onlyFurniture(s, owned) {
  const count = {}; for (const c of s.contents ?? []) if (!c.stands) count[c.block] = (count[c.block] ?? 0) + 1;
  const short = Object.entries(s.needs).map(([k, n]) => { const o = owned(k); return [k, n - o.carried - o.stored]; }).filter(([, n]) => n > 0);
  return short.length && short.every(([k, n]) => (count[k] ?? 0) >= n) ? `Of the building itself nothing is missing: floor, walls and roof can go up with what is owned. What is missing (${short.map(([k, n]) => `${n} ${k}`).join(', ')}) only stands in it, and can be set in on any later day.` : '';
}

/** A design held against its site, in words, with what is owned beside what it takes, and its own things near by. */
export function describeSurvey(s, owned, things = [], torn = null, own = null) {
  if (!s) return 'It has not been measured yet.';
  if (s.questions?.length) return `It leaves open: ${s.questions.join(' ')}`;
  if (!s.loaded) return 'The place is too far away to measure from here.';
  const inside = s.inside?.length ? `Inside it stand already, and stay as they are: ${s.inside.map(thing).join(', ')}.` : '';
  const put = s.contents ?? []; const lack = put.filter((c) => !c.stands); const sp = s.space;
  const room = sp ? `Inside it has ${sp.floor} blocks of floor to stand on${sp.taken ? `, ${sp.taken} of them under what stands in it by the design` : ''}.` : '';
  const furnished = s.unfurnished ? 'The design does not say what stands in it.' : !sp ? '' : !put.length ? 'By the design nothing stands in it.'
    : lack.length ? `Still to be put in its place inside: ${lack.map((c) => { const o = owned(c.block); return `${thing(c)} (it carries ${o.carried}${o.stored ? `, ${o.stored} in chests` : ''})`; }).join(', ')}. What stands somewhere else now has to be taken up there and carried here; \`build\` puts it in.` : 'All that belongs in it stands in it.';
  if (s.built) return [`All ${s.total} blocks of it stand. It is built.`, lieOf(s, things), room, furnished, inside].filter(Boolean).join(' ');
  const needs = Object.entries(s.needs).map(([k, n]) => {
    const o = owned(k);
    return `${n} ${k} (has ${o.carried + o.stored}${o.stored ? `, ${o.stored} of them in chests` : ''}${o.carried + o.stored < n ? `, ${n - o.carried - o.stored} short` : ''})`;
  });
  return [
    lieOf(s, things),
    `${s.right} of its ${s.total} blocks stand${s.right ? ` (${Object.entries(s.parts).map(([k, v]) => `${k} ${v.done}/${v.of}`).join(', ')})` : ''}.`,
    `It still takes: ${needs.join(', ') || 'nothing more'}.`, onlyFurniture(s, owned),
    s.stand_on ? `Besides that it has to carry 8 or more blocks to stand on while it builds high (${s.stand_on.join(', ')}); they are taken down again.` : '',
    s.fill ? `${s.fill} of those only fill up the ground under and round it, because it falls away there; on flat ground they are not needed.` : '',
    liftWords(s) ?? '', groundWords(s, own) ?? '',
    room, furnished,
    s.clear ? `${s.clear} blocks stand in its way and will be cleared first.` : 'Nothing stands in its way.',
    torn ?? '',
    Object.keys(s.rock ?? {}).length ? `Of those only a tool that breaks rock takes away: ${Object.entries(s.rock).map(([k, n]) => `${n} ${k}`).join(', ')}.` : '',
    inside,
    s.breaks?.length ? `Where its walls, floor or roof come stand ${s.breaks.map(thing).join(', ')}: ${s.breaks.length > 1 ? 'those' : 'that'} would be broken, with what is in it. With the corner or the size changed, so that they are inside, they stay.` : '',
    s.ground && s.floor_y != null && !s.right ? `The ground there is at y ${s.ground[0] === s.ground[1] ? s.ground[0] : `${s.ground[0]} to ${s.ground[1]}`}; its floor would be at y ${s.floor_y}.` : '',
    s.no_ground ? `Under ${s.no_ground} of its columns there is no ground close by.` : '',
    s.wet ? `${s.wet} of its columns are under water.` : '',
  ].filter(Boolean).join(' ');
}

/** What it has put away and seen in chests, as it last saw them. */
export function describeStores(chests, where) {
  const full = chests.filter((c) => Object.keys(c.contents ?? {}).length);
  if (!full.length) return 'Nothing in any chest it has opened.';
  const d = (c) => (where?.x == null ? Infinity : Math.hypot(c.x - where.x, c.y - where.y, c.z - where.z));
  return full.sort((a, b) => d(a) - d(b)).slice(0, 10).map((c) => `- ${c.block} at ${c.x} ${c.y} ${c.z}${Number.isFinite(d(c)) ? `, ${Math.round(d(c))} blocks away` : ''}${c.mc_day != null ? `, last seen on day ${c.mc_day}` : ''}${c.mine ? '' : ' (it has put nothing in this one itself)'}: ${list(c.contents)}`).join('\n');
}
