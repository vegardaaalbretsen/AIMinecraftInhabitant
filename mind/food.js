// How it stands with food, counted from the log: what there is, what it came from and what that took. One lived thirty-seven
// days from one salmon to the next and never saw it as one thing. Facts and what a source gives; never what to do.
import { EDIBLE } from './needs.js';

const DAYS = 6; // looked back on
/** How many of the 20 points of food each fills. */
export const FILLS = { bread: 5, cooked_beef: 8, cooked_porkchop: 8, cooked_mutton: 6, cooked_chicken: 6, cooked_rabbit: 5, cooked_salmon: 6, cooked_cod: 5, baked_potato: 5, golden_carrot: 6, carrot: 3, apple: 4, beetroot: 1, melon_slice: 2, sweet_berries: 2, glow_berries: 2, beef: 3, porkchop: 3, mutton: 2, chicken: 2, rabbit: 3, salmon: 2, cod: 2, potato: 1, rotten_flesh: 4, cookie: 2, pumpkin_pie: 8, mushroom_stew: 6, dried_kelp: 1 };
const points = (o) => Object.entries(o ?? {}).reduce((s, [k, n]) => s + (EDIBLE.test(k) ? (FILLS[k] ?? 2) * n : 0), 0);
const FROM = { hunt: 'hunting', fish: 'fishing', harvest: 'its field', collect: 'gathering', craft: 'the crafting table', search: 'looking for something', defend: 'fights', pick_up: 'what lay about' };
const RAW = /^(beef|porkchop|mutton|chicken|rabbit|salmon|cod|wheat|potato|carrot|beetroot|apple|rotten_flesh|sweet_berries|glow_berries|melon_slice)$/;

/** @param {any} log @param {any} p what it perceives @param {{contents:Record<string,number>}[]} chests */
export function describeFood(log, p, chests = []) {
  const day = p?.where?.mc_day; if (day == null) return null; const since = Math.max(0, day - DAYS); const got = {};
  for (const r of log.db.prepare("SELECT details FROM events WHERE kind = 'action_result' AND mc_day >= ? AND json_extract(details, '$.skill') IN ('hunt','fish','harvest','collect','search','defend','pick_up')").all(since)) {
    const d = JSON.parse(r.details); const g = got[d.skill] ??= { ms: 0, n: 0, points: 0, things: {} }; const raw = Object.fromEntries(Object.entries(d.gained ?? {}).filter(([k]) => RAW.test(k))); if (!['hunt', 'fish', 'harvest'].includes(d.skill) && !Object.keys(raw).length) continue;
    g.ms += d.ms ?? 0; g.n++; for (const [k, n] of Object.entries(raw)) { g.things[k] = (g.things[k] ?? 0) + n; }
  }
  const ever = (s) => log.db.prepare("SELECT COUNT(*) n FROM events WHERE kind = 'action_result' AND json_extract(details, '$.skill') = ? AND json_extract(details, '$.ok') = 1").get(s).n;
  const carried = points(p.inventory); const stored = chests.reduce((s, c) => s + points(c.contents), 0);
  const lines = Object.entries(got).filter(([, g]) => g.n).map(([s, g]) => `${FROM[s]}: ${Object.entries(g.things).map(([k, n]) => `${n} ${k}`).join(', ') || 'nothing'} in ${g.n} time(s), ${Math.max(1, Math.round(g.ms / 60_000))} min`);
  const low = log.db.prepare("SELECT COUNT(DISTINCT mc_day) n FROM events WHERE kind = 'choice_input' AND mc_day >= ? AND CAST(json_extract(details, '$.perception.food') AS REAL) <= 8").get(since).n;
  const never = [ever('sow') ? null : 'sown anything', ever('breed') ? null : 'had animals bear young', ever('fish') ? null : 'fished with a rod'].filter(Boolean);
  return [`Food: it carries enough to fill ${carried} of the 20 points of a full stomach, and ${stored} more lie in the chests it knows. A day of work empties a good part of a stomach, and only a full one heals.`,
    lines.length ? `Where its food came from in the last ${day - since || 1} days: ${lines.join('; ')}.` : `In the last ${day - since || 1} days it has got no food by its own hands.`, low ? `On ${low} of those days it stood there nearly starved.` : '',
    never.length ? `In its whole life it has never ${never.join(', nor ')}.` : ''].filter(Boolean).join(' ');
}

/** What each way to food gives and takes, counted in the game: nobody guesses it. */
export const SOURCES = 'What food takes: a wild animal feeds one for a day and is gone; the next is further off. 80 blocks of wheat, nine by nine with one block of water in the middle, take a hoe, 80 seeds and about five minutes, are ripe after one to three days, and give some 26 loaves, 130 points of food, and the seeds for the next, every time, for two minutes of work. One can begin with ten seeds and sow all it gives again. Potatoes and carrots fill without being made into anything. Two animals behind a fence, fed two of what they eat, have a young one every five minutes, grown up in a day; from a herd of eight, four can be eaten and eight are there again two days later. A rod gives two or three fish a minute, from dry ground, by day and by night. One who feeds three costs no more time than one who feeds himself. A meal in the pocket on every walk is what keeps a wound from becoming a death.';
