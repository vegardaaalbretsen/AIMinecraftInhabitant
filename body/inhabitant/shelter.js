// Closing itself in, as one action. The reflexes could do this all along (Mindcraft's digIn); the Planner had to dig and
// place block by block, and left the hole open more often than not. Whether and when to do it stays the Planner's choice.
import * as skills from '../src/agent/library/skills.js';
import Vec3 from 'vec3';
import { inv } from './helpers.js';

const ENOUGH = 10; // blocks: a cell one wide and two high, closed all round on open ground
const soil = (bot) => (inv(bot).dirt ?? 0) + (inv(bot).grass_block ?? 0);

const FIRM = /^(dirt|grass_block|podzol|coarse_dirt|rooted_dirt|mycelium|stone|deepslate|andesite|diorite|granite|tuff|sandstone|terracotta|\w+_terracotta|clay|mud|packed_mud|snow_block)$/;
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];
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
  const ended = 'closed in';
  const p = bot.entity.position.floored();
  return { ended, told: `${ended}, at ${p.x} ${p.y} ${p.z}` };
}

export const SHELTER_SKILLS = {
  shelter: {
    description: 'Close itself in where it stands: a hole or cell just big enough, with solid blocks on every side and overhead, so nothing can reach it. Uses about 5 to 10 dirt it carries, or digs that much first. It ends as soon as it is closed in; work, or waiting, goes on from there. To come out, go_to any place: it digs its way.',
    args: {},
    timeout_s: 180, retry_when: ['inventory'],
    needs: (bot) => (bot.entity.isInWater ? ['dry ground to stand on'] : []),
    run: shelter,
    done: (_bot, a) => a._closed === true,
  },
};
