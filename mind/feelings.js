// What moves it from day to day besides its body: drives that rise with time and fall with events, and a mood that
// events push and time fades. Code works both out of the event log each time, so nothing about them can be lost, and no
// model decides how it feels. They say how it is, never what to do about it (rule 1).
import { needs, EDIBLE } from './needs.js';
import { inWords } from './impressions.js';
import { instincts } from './instincts.js';

const DAY = 24000;
const HALF_LIFE = 8000; // ticks after which half of a push on the mood is left: a third of a day
export const SICK_OF_IT = 0.6;
export const DRIVES = ['supplies', 'curiosity', 'pride', 'company', 'comfort', 'attachment', 'fear', 'beauty'];
const between = (v, a, b) => Math.min(b, Math.max(a, v));
const two = (v) => Math.round(v * 100) / 100 || 0;

/** How strongly a character feels each drive, from its temperament file. Anything missing or odd is ordinary. */
export function drivesOf(t) {
  return Object.fromEntries(DRIVES.map((k) => [k, Number.isFinite(t?.[k]) ? between(t[k], 0.3, 1.7) : 1]));
}

const when = (e) => e.mc_day * DAY + (e.mc_time ?? 0);

/** What an event does to the mood, or null. `felt` is how strongly it feels anything, `company` how much people matter to it. */
function push(e, felt, company, bound = []) {
  const d = e.details ?? {};
  const v = {
    death: () => (d.message ? [-0.6, `it died (${d.message})`] : null), // the body reports a death twice; this one has the cause
    damaged: () => [-0.03 * Math.min(8, d.amount ?? 1), `it was hurt${d.by ? ` by a ${d.by}` : ''}`],
    loss_noticed: () => [-0.3, 'something of its own was gone'],
    project_failed: () => [-0.2, 'something it tried could not be done'],
    project_stalled: () => [-0.15, 'nothing came of its work for a while'],
    project_finished: () => [0.25, 'it finished a piece of work'],
    goal_finished: () => [0.6, `it reached a goal: ${d.goal}`],
    received: () => [0.3, `${d.from ?? 'someone'} gave it ${d.item ?? 'something'}`],
    person_met: () => { const b = bound.find((k) => k.name === d.name); return b ? [0.35 * b.strong, `it was together with ${b.called}`] : [0.15 * company, `it saw ${d.name}`]; },
    promise_broken: () => (d.by === 'self' ? [-0.15, `it did not do what it had promised ${d.to}`] : [-0.3, `${d.by} broke a promise`]),
    promise_kept: () => (d.by === 'self' ? [0.15, `it kept its word to ${d.to}`] : [0.25, `${d.by} kept a promise`]),
    slept: () => [0.15, 'it slept'],
    night_spent: () => (d.comfort <= 0.25 ? [0.25, 'it spent the night in its own room, in its own bed'] : d.comfort >= 0.6 ? [-0.25, `of how it had to spend the night: ${d.why}`] : null),
    own_work_lost: () => [-Math.min(0.5, 0.1 + 0.005 * (d.blocks ?? 0)) * (d.bond ?? 1), `it tore down its own work: ${d.what}`],
    dream_set: () => [0.4, 'it knows what it wants its life to be about'],
    dream_reached: () => [1, 'what it dreamt of has come true'],
    first_impressions: () => { const s = [...(d.felt ?? [])].sort((a, b) => Math.abs(b.pull) - Math.abs(a.pull))[0]; return s && Math.abs(s.pull) >= 0.3 ? [0.25 * s.pull, `it came across ${inWords(s.thing)} for the first time`] : null; },
  }[e.kind]?.();
  return v && [v[0] * felt, v[1]];
}
const PUSHES = ['death', 'damaged', 'loss_noticed', 'project_failed', 'project_stalled', 'project_finished', 'goal_finished', 'received', 'person_met', 'slept', 'first_impressions', 'promise_broken', 'promise_kept', 'night_spent', 'own_work_lost', 'dream_set', 'dream_reached'];

/** Whether walls are mostly what a hole in the ground has for walls. */
const earth = (walls = {}) => { const n = Object.entries(walls); const soft = n.filter(([k]) => /dirt$|^grass_block$|^gravel$|sand$|^podzol$|^snow_block$/.test(k)); const sum = (l) => l.reduce((s, [, c]) => s + c, 0); return sum(soft) > sum(n) / 2; };
const IDLE_HALF_MS = 240_000; // real time after which half of the tedium of a wait is left
/**
 * How long it has just sat still, in minutes, the last ones counting most; and how many of the last ten it was.
 * Sleep is not counted: nobody is bored asleep.
 */
export function idle(log, now = Date.now()) {
  const rows = log.db.prepare("SELECT real_time, json_extract(details, '$.ms') ms FROM events WHERE kind = 'action_result' AND real_time > ? AND json_extract(details, '$.skill') = 'wait' ORDER BY id DESC LIMIT 60").all(new Date(now - 1_800_000).toISOString());
  let felt = 0; let recent = 0;
  for (const r of rows) { const age = Math.max(0, now - Date.parse(r.real_time)); felt += ((r.ms ?? 0) / 60_000) * 0.5 ** (age / IDLE_HALF_MS); if (age < 600_000) recent += (r.ms ?? 0) / 60_000; }
  return { felt, recent: Math.min(10, Math.round(recent)) };
}

/** @returns {{level:number, word:string, why:string[]}} from -1 (as low as it gets) to 1 */
export function mood(log, where, { intensity = 1, drives = {}, bound = [] } = {}) {
  if (where?.mc_day == null) return { level: 0, word: 'even', why: [] };
  const now = where.mc_day * DAY + (where.mc_time ?? 0);
  const rows = log.db.prepare(`SELECT kind, details, mc_day, mc_time FROM events WHERE mc_day IS NOT NULL AND kind IN (${PUSHES.map(() => '?').join(',')}) ORDER BY id DESC LIMIT 300`).all(...PUSHES);
  const by = new Map();
  for (const r of rows) {
    const age = Math.max(0, now - when(r));
    if (age > 3 * DAY) continue;
    const p = push({ ...r, details: JSON.parse(r.details) }, intensity, drives.company ?? 1, bound);
    if (p) by.set(p[1], (by.get(p[1]) ?? 0) + p[0] * 0.5 ** (age / HALF_LIFE));
  }
  const still = idle(log).felt; if (still >= 1) by.set('it sat about with nothing to do', -0.08 * still * intensity * (drives.curiosity ?? 1));
  const level = two(Math.tanh([...by.values()].reduce((s, v) => s + v, 0)));
  const why = [...by].filter(([, v]) => Math.abs(v) >= 0.05).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 3).map(([k]) => k);
  return { level, word: word(level), why };
}
const word = (v) => (v <= -0.6 ? 'very low' : v <= -0.2 ? 'low' : v < 0.2 ? 'even' : v < 0.6 ? 'good' : 'very good');

/**
 * The body's needs and the character's own drives, each from 0 (fine) to 1 (urgent).
 * @param {{log?:any, lastSleptDay?:number|null, drives?:object, stored?:object}} o stored: what lies in its chests
 */
export function allNeeds(p, { log = null, lastSleptDay = null, drives = {}, stored = {}, home = null, bed = null, bound = [] } = {}) {
  const out = needs(p, { lastSleptDay });
  if (!log || p?.where?.mc_day == null) return out;
  const now = p.where.mc_day * DAY + (p.where.mc_time ?? 0);
  const since = (kinds) => {
    const e = log.db.prepare(`SELECT mc_day, mc_time FROM events WHERE mc_day IS NOT NULL AND kind IN (${kinds.map(() => '?').join(',')}) ORDER BY id DESC LIMIT 1`).get(...kinds);
    return e ? Math.max(0, now - when(e)) / DAY : null;
  };
  const add = (k, raw, why) => { out[k] = { level: two(between(raw * (drives[k] ?? 1), 0, 1)), why }; };
  const all = { ...stored }; for (const [k, n] of Object.entries(p.inventory ?? {})) all[k] = (all[k] ?? 0) + n;
  const food = Object.entries(all).filter(([k]) => EDIBLE.test(k)).reduce((s, [, n]) => s + n, 0);
  const kinds = Object.keys(all).length;
  add('supplies', 1 - 0.5 * Math.min(1, food / 16) - 0.5 * Math.min(1, kinds / 16), `owns ${food} food and ${kinds} kinds of things, counting its chests`);
  // sitting in a hole until morning is dull, and the duller the longer it lasts: how soon depends on how much it wants to see something new
  const sat = idle(log); const dull = between((sat.felt / 5) * (drives.curiosity ?? 1), 0, 1);
  out.boredom = { level: two(dull), why: sat.recent ? `it sat still for ${sat.recent} of the last 10 minutes${dull >= SICK_OF_IT ? ', and is sick of it' : dull >= 0.3 ? ', and it begins to drag' : ''}` : 'it has not been sitting still' };
  if (home) {
    const out_ = home.outside?.length ?? 0;
    add('home', home.gone ? 0.8 : home.closed ? Math.min(0.4, 0.1 * out_ + (earth(home.walls) ? 0.2 : 0) + (home.door ? 0 : 0.1)) : (home.roof ? 0.3 : 0.5) + 0.05 * (home.open_sides?.length ?? 0) + 0.02 * Math.min(5, out_),
      home.gone ? 'its bed is gone' : home.closed ? `its bed stands in a closed room${earth(home.walls) ? ' with walls mostly of earth' : ''}${out_ ? `, but ${out_} of its things stand outside it` : ', with its things'}` : `its bed stands ${home.roof ? 'where anything can walk in' : 'under the open sky, where anything can walk up to it'}`);
  }
  // what the log does not hold is not claimed: it is felt as half urgent, and said to be unknown
  const drive = (k, d, days, said, never) => add(k, d == null ? 0.5 : d / days, d == null ? never : `${ago(d)} since it last ${said}`);
  const ago = (d) => (d < 1 ? 'less than a day' : `${Math.floor(d)} day(s)`);
  // how the land about it looks: what it minds of that is its own, from its temperament
  const l = p.leftovers; if (l?.near) add('beauty', between(l.near / 12 + l.near_blocks / 80, 0, 1), `within 32 blocks stand ${l.near} pillars, rows and loose blocks that were only put up to get somewhere, ${l.near_blocks} blocks in all`);
  drive('curiosity', since(['first_impressions']), 2, 'came across anything new', 'it remembers nothing new yet');
  drive('pride', since(['project_finished', 'goal_finished']), 2, 'finished a piece of work', 'it remembers no finished work yet');
  drive('company', since(['person_met', 'received', 'heard']), 3, 'saw or heard anyone', 'it does not remember seeing anyone');
  return { ...out, ...instincts(p, { log, home, bed, drives, bound }) };
}
