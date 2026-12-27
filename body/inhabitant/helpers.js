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

