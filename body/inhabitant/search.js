// Looking for something it does not see yet: walks one way over land and stops as soon as the thing is in sight.
// Before this, a search was a string of walks to guessed places, one model call each, with a look only at the end of each
// (Toto: 34 walks in a day for a chicken). What to look for, and which way, is the Planner's choice.
//
// Fair play: it only finds what it can see (perceive.js, known.js), as a player walking the same way would.
import * as skills from '../src/agent/library/skills.js';
import pf from 'mineflayer-pathfinder';
import Vec3 from 'vec3';
import { near, isNight } from './helpers.js';
import { entityMeta } from './things.js';
import { isTrunk, isBuiltIn } from './tree.js';

import { ANY } from './names.js';

export const WAYS = { north: [0, -1], north_east: [1, -1], east: [1, 0], south_east: [1, 1], south: [0, 1], south_west: [-1, 1], west: [-1, 0], north_west: [-1, -1] };
const LEG = 24;       // blocks walked at a time
const TURNS = [0, 45, -45, 90, -90];
const FAR = 160;      // blocks, unless it says otherwise
const MINUTES = 4;

/** Where the thing is, if it can see it: a creature, an item on the ground, or a block. bot.entities lists only what it sees or saw a moment ago (known.js). */
export function inSight(bot, what) {
  const found = Object.values(bot.entities)
    .filter((e) => e !== bot.entity && e.position)
    .filter((e) => { const n = e.name === 'item' ? dropped(e) : e.name; return n === what || (ANY.test(what) && !!n?.endsWith(`_${what}`)); })
    .sort((a, b) => a.position.distanceTo(bot.entity.position) - b.position.distanceTo(bot.entity.position));
  const e = found.find((x) => !young(bot, x)) ?? found[0];
  const p = e ? e.position.floored() : (what === 'log' || isTrunk(what) ? tree(bot, what) : ANY.test(what) ? near(bot, `*_${what}`, 48)?.position : bot.registry.blocksByName[what] ? near(bot, what, 48)?.position : null);
  return p ? { x: p.x, y: p.y, z: p.z } : null;
}
/** The nearest log that is not in something built: with those counted, one who stood by a hut of logs saw "a tree" every time and never got to a wood. */
const tree = (bot, what) => bot.findBlocks({ matching: (b) => !!b && (what === 'log' ? isTrunk(b.name) : b.name === what), maxDistance: 48, count: 200 }).sort((a, b) => a.distanceTo(bot.entity.position) - b.distanceTo(bot.entity.position)).find((p) => !isBuiltIn(bot, p));
const dropped = (e) => { try { return e.getDroppedItem()?.name; } catch { return null; } };
const young = (bot, e) => { try { return !!entityMeta(bot, e, 'baby'); } catch { return false; } };

/** Goes up to a creature it saw at a spot, until it is in sight from near by or it stands there. A walk that is cut short is taken up again. */
export async function goUpTo(bot, what, p, near = 10) {
  for (let i = 0; i < 3 && !bot.interrupt_code && Math.hypot(bot.entity.position.x - p.x, bot.entity.position.z - p.z) > near + 2; i++) { try { await skills.goToGoal(bot, new pf.goals.GoalNear(p.x, p.y, p.z, near)); } catch { /* once more, from here */ } }
  return inSight(bot, what);
}

/** The end of a leg in the direction walked, turned by some degrees. */
export function legEnd(from, way, turn, length = LEG) {
  const angle = Math.atan2(way[1], way[0]) + (turn * Math.PI) / 180;
  return { x: Math.round(from.x + Math.cos(angle) * length), z: Math.round(from.z + Math.sin(angle) * length) };
}

/** The height to stand at on top of the land in a column, or null when that is not loaded. Trees do not count as land. */
export function landAt(bot, x, z, y) {
  for (let h = y + 40; h > y - 60; h--) {
    const b = bot.blockAt(new Vec3(x, h, z), false);
    if (!b) return null;
    if (b.boundingBox === 'block' && !/leaves$|_log$|_wood$|mushroom_block|mushroom_stem/.test(b.name)) return h + 1;
    if (b.name === 'water') return h;
  }
  return null;
}

async function search(bot, a) {
  const from = bot.entity.position.clone(); const until = Date.now() + MINUTES * 60_000; const dark = isNight(bot);
  const far = Math.min(300, Math.max(LEG, a.distance ?? FAR));
  const passed = new Map(); let ended = null;
  const look = () => {
    for (const e of Object.values(bot.entities)) if (e !== bot.entity && ['animal', 'water_creature', 'passive', 'mob', 'hostile', 'player'].includes(e.type)) { const n = e.type === 'player' ? e.username : e.name; const p = e.position.floored(); if (!passed.has(n)) passed.set(n, { name: n, kind: e.type, x: p.x, y: p.y, z: p.z }); }
    a._found ??= inSight(bot, a.what);
    if (a._found) ended = 'it saw one';
    else if (!dark && isNight(bot)) ended = 'it got dark';
    else if (Date.now() > until) ended = 'the time was up';
    return ended;
  };
  look();
  while (!ended && !bot.interrupt_code) {
    const start = bot.entity.position.clone(); let moved = false;
    if (start.xzDistanceTo(from) >= far) { ended = 'it had walked that far'; break; }
    for (const turn of TURNS) {
      const to = legEnd(start, WAYS[a.direction], turn);
      const eyes = setInterval(() => { if (look()) bot.pathfinder.stop(); }, 700);
      try { 
        // to the top of the land there: aimed at the column alone, the way there led down through a cave (Toto, to y 20)
        const y = landAt(bot, to.x, to.z, Math.floor(start.y));
        await skills.goToGoal(bot, y == null ? new pf.goals.GoalNearXZ(to.x, to.z, 3) : new pf.goals.GoalNear(to.x, y, to.z, 4));
      } catch { /* it turns, or it was stopped below */ } finally { clearInterval(eyes); }
      if (bot.interrupt_code || ended) break;
      if ((moved = bot.entity.position.xzDistanceTo(start) > LEG / 2)) break;
    }
    if (!ended && !moved) ended = 'there was no way on';
  }
  // a creature moves on: go up to it, so it is still in sight when the next choice is made
  if (a._found && !bot.registry.blocksByName[a.what] && !ANY.test(a.what) && !bot.interrupt_code) a._found = (await goUpTo(bot, a.what, a._found)) ?? a._found;
  if (a._found && bot.registry.entitiesByName[a.what] && bot.inhabitant) (bot.inhabitant.spotted ??= new Map()).set(a.what, { ...a._found, at: Date.now() });
  const at = bot.entity.position.floored(); const walked = Math.round(bot.entity.position.xzDistanceTo(from));
  const told = a._found ? `saw ${a.what} at ${a._found.x} ${a._found.y} ${a._found.z}`
    : `${ended ?? 'cut off'}: did not find ${a.what} on ${walked} blocks ${a.direction}, from ${Math.floor(from.x)} ${Math.floor(from.z)} to ${at.x} ${at.z}${passed.size ? `; creatures it passed: ${[...passed.values()].slice(0, 8).map((o) => (o.kind === 'player' ? o.name : `${o.name} (at ${o.x} ${o.y} ${o.z})`)).join(', ')}` : ''}`;
  skills.log(bot, told);
  return { found: a._found ?? null, walked, ended, told, passed: [...passed.values()].filter((o) => ['animal', 'water_creature', 'passive'].includes(o.kind)).slice(0, 12) };
}

export const SEARCH_SKILLS = {
  search: {
    description: 'Look for something it does not see yet: walk over land in one direction with open eyes and stop as soon as it is in sight. what: one creature, block or item on the ground, by its exact game name. direction: north, north_east, east, south_east, south, south_west, west or north_west. distance: how far at most, in blocks (160 if left out). It also stops when night falls. Going another way than before shows new ground.',
    args: { what: 'string', direction: 'string', distance: 'number?' },
    timeout_s: 300, retry_when: ['sight', 'time'],
    needs: (bot, a) => {
      const miss = []; const r = bot.registry;
      if (!WAYS[a.direction]) miss.push(`direction to be one of ${Object.keys(WAYS).join(', ')}`);
      if (!r.entitiesByName[a.what] && !r.blocksByName[a.what] && !r.itemsByName[a.what] && !ANY.test(a.what)) miss.push(`a creature, block or item called ${a.what}`);
      return miss;
    },
    run: search,
    done: (_bot, a) => !!a._found,
  },
};
