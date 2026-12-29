// Small helpers the skills share. Every block search goes through bot.findBlocks, so only blocks it has seen count.
import * as mc from '../src/utils/mcdata.js';
import { isHostile } from '../src/agent/library/mobs.js';
import { perceive } from './perceive.js';

export const NIGHT_FROM = 12542; // a player can sleep from this time of day ...
export const NIGHT_TO = 23459;   // ... until this one, or in a thunderstorm

export const inv = (bot) => { const c = {}; for (const it of bot.inventory.items()) c[it.name] = (c[it.name] ?? 0) + it.count; return c; };
export const has = (bot, name, n = 1) => (inv(bot)[name] ?? 0) >= n;
export const dist = (bot, p) => bot.entity.position.distanceTo(p);
export const near = (bot, names, range) => {
  const list = Array.isArray(names) ? names : [names];
  const pos = bot.findBlocks({ matching: (b) => !!b && list.some((n) => (n.startsWith('*') ? b.name.endsWith(n.slice(1)) : b.name === n)), maxDistance: range, count: 1 });
  return pos.length ? bot.blockAt(pos[0]) : null;
};
/** Hostile creatures it knows of right now: in sight, or a moment ago (known.js), so one behind a tree or on its heels counts. */
export const hostilesNear = (bot, range) => Object.values(bot.entities).filter((e) => e !== bot.entity && e.position && isHostile(e) && dist(bot, e.position) <= range);
export const hostilesSeen = (bot, range) => perceive(bot, isHostile, { blocks: false }).entities.filter((e) => e.hostile && e.distance <= range);
export const isNight = (bot) => { const t = bot.time?.timeOfDay ?? 0; return (t >= NIGHT_FROM && t <= NIGHT_TO) || (!!bot.isRaining && bot.thunderState > 0); }; // thunder counts only in rain: the game also sends it on clear days
export const item = (name) => mc.getItemId(name) != null;
export const block = (name) => mc.getBlockId(name) != null;

/** What a recipe takes and what of it is not carried, by the recipe that lacks the least. "Ingredients missing" alone was met five times over. */
export function lacking(all, have, name) {
  // a red bed is also a black bed and red dye: told only of a bed or wool it has, or she goes looking for a black one
  const [, kind] = /_(bed|wool|carpet)$/.exec(name) ?? []; const other = (r) => Object.keys(r[0]).find((k) => kind && k !== name && k.endsWith(`_${kind}`));
  const plain = all.filter((r) => !other(r) || (have[other(r)] ?? 0) > 0); const recipes = plain.length ? plain : all; const dye = all.find((r) => other(r)); const dyed = dye && !recipes.includes(dye) ? `. Or ${Object.keys(dye[0]).find((k) => /_dye$/.test(k)) ?? 'dye'} on a ${kind} of any other colour` : '';
  const short = (r) => Object.entries(r[0]).map(([k, n]) => [k, n - (have[k] ?? 0)]).filter(([, n]) => n > 0); const sum = (r) => short(r).reduce((s, [, n]) => s + n, 0);
  const best = [...recipes].sort((a, b) => sum(a) - sum(b))[0]; const words = (l) => l.map(([k, n]) => `${n} ${k}`).join(', ');
  return `${words(short(best))} more for ${name}: it takes ${words(Object.entries(best[0]))}${best[1]?.craftedCount > 1 ? ` and gives ${best[1].craftedCount}` : ''}${dyed}`;
}
