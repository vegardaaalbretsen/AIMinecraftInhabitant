// Closing itself in, as one action. The reflexes could do this all along (Mindcraft's digIn); the Planner had to dig and
// place block by block, and left the hole open more often than not. Whether and when to do it stays the Planner's choice.
import * as skills from '../src/agent/library/skills.js';
import Vec3 from 'vec3';
import { inv, NIGHT_FROM } from './helpers.js';

const ENOUGH = 10; // blocks: a cell one wide and two high, closed all round on open ground
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const soil = (bot) => (inv(bot).dirt ?? 0) + (inv(bot).grass_block ?? 0);

const FIRM = /^(dirt|grass_block|podzol|coarse_dirt|rooted_dirt|mycelium|stone|deepslate|andesite|diorite|granite|tuff|sandstone|terracotta|\w+_terracotta|clay|mud|packed_mud|snow_block)$/;
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const EVENING = 4000; // ticks before dark from which it stays in: with the night, just under 13 minutes

const MORNING = 23900; // a little after a bed would wake it: by then the light is back

/** What until_light means at a time of day: stay in, or how many ticks are left before it is worth staying in. */
export function stayIn(t) {
  if (t >= NIGHT_FROM && t < MORNING) return { stay: true, dark: true, toDark: 0 };
  const toDark = t >= MORNING ? NIGHT_FROM + 24000 - t : NIGHT_FROM - t;
  return { stay: toDark <= EVENING, dark: false, toDark };
}

/** Ground where a hole closes well: firm two deep and firm on every side, with room to stand. Not a treetop, a stair or a slope. */
export function goodSpot(bot, p) {
  const at = (x, y, z) => bot.blockAt(p.offset(x, y, z), false);
  if (![0, 1].every((y) => { const b = at(0, y, 0); return b && b.boundingBox === 'empty' && !/water|lava|fire/.test(b.name); })) return false;
  if (!FIRM.test(at(0, -1, 0)?.name ?? '') || at(0, -2, 0)?.boundingBox !== 'block') return false;
  return SIDES.every(([x, z]) => FIRM.test(at(x, -1, z)?.name ?? '') && !/water|lava/.test(at(x, 0, z)?.name ?? ''));
}

/** Walks to the nearest such ground, within 16 blocks, that is not where it just failed. */
async function toGoodSpot(bot, tried) {
  const me = bot.entity.position.floored(); let best = null; let least = Infinity;
  for (let x = -16; x <= 16; x++) for (let z = -16; z <= 16; z++) for (let y = -14; y <= 4; y++) {
    const d = Math.hypot(x, z) + 2 * Math.abs(y); if (d >= least) continue;
    const p = new Vec3(me.x + x, me.y + y, me.z + z);
    if (tried.some((t) => t.distanceTo(p) < 2) || !goodSpot(bot, p) || bot.inhabitant?.canSeeSpot?.(p.offset(0, -1, 0)) === false) continue;
    best = p; least = d;
  }
  if (!best) return false;
  tried.push(best);
  return skills.goToPosition(bot, best.x, best.y, best.z, 0.5);
}

async function shelter(bot, a) {
  a._closed = await skills.digIn(bot);
  if (!a._closed && !bot.interrupt_code && soil(bot) < ENOUGH) {
    await skills.collectBlock(bot, 'dirt', ENOUGH - soil(bot));
    if (!bot.interrupt_code) a._closed = await skills.digIn(bot);
  }
  const tried = [bot.entity.position.floored()];
  while (!a._closed && !bot.interrupt_code && tried.length <= 3 && (await toGoodSpot(bot, tried))) a._closed = await skills.digIn(bot);
  if (!a._closed) { skills.log(bot, `Not closed in: it carries ${soil(bot)} dirt, and this spot may be uneven, wet or too hard to dig.`); return { ended: 'not closed in' }; }
  let ended = 'closed in';
  const now = () => stayIn(bot.time?.timeOfDay ?? 0); const { stay, toDark } = now();
  if (a.until_light && !stay) ended = `closed in, but dark is still ${Math.round(toDark / 1200)} minutes away, so it did not wait`;
  else if (a.until_light) {
    let dark = now().dark;
    bot.modes.pause('unstuck'); // standing still is the point
    const health = bot.health;
    while (!bot.interrupt_code) {
      dark ||= now().dark;
      if (dark && !now().dark) { ended = 'it is light'; break; }
      if (!skills.isSheltered(bot)) { ended = 'the shelter was opened'; break; }
      if (bot.health < health - 1) { ended = 'something hurt it inside'; break; }
      await wait(500);
    }
  }
  const p = bot.entity.position.floored();
  return { ended, told: `${ended}, at ${p.x} ${p.y} ${p.z}` };
}

export const SHELTER_SKILLS = {
  shelter: {
    description: 'Close itself in where it stands: a hole or cell just big enough, with solid blocks on every side and overhead, so nothing can reach it. Uses about 5 to 10 dirt it carries, or digs that much first. until_light: true to stay inside until morning; it can be called up to 3 minutes before dark for that. To come out, go_to any place: it digs its way.',
    args: { until_light: 'boolean?' },
    timeout_s: 840, retry_when: ['inventory'],
    needs: (bot) => (bot.entity.isInWater ? ['dry ground to stand on'] : []),
    run: shelter,
    done: (_bot, a) => a._closed === true,
  },
};
