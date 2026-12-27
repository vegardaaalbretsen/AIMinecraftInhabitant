// Putting a bed down. A bed takes two blocks: the one named, and the one beside it in the direction the player looks.
// Mindcraft looks wherever it stood, so in a small room the other half met a wall and the server refused the bed
// (Halvor, day 48, with one free side of four).
import Vec3 from 'vec3';
import * as skills from '../src/agent/library/skills.js';
import { dist } from './helpers.js';

const WAYS = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const free = (b) => !!b && (['air', 'cave_air'].includes(b.name) || (b.boundingBox === 'empty' && !/water|lava/.test(b.name)));
const solid = (b) => b?.boundingBox === 'block';

/** The directions in which the other half has room, those first where somebody can stand at the near end and look that way. */
export function bedWays(bot, at) {
  const open = WAYS.filter(([x, z]) => free(bot.blockAt(at.offset(x, 0, z))));
  const stands = ([x, z]) => { const p = at.offset(-x, 0, -z); return free(bot.blockAt(p)) && free(bot.blockAt(p.offset(0, 1, 0))) && solid(bot.blockAt(p.offset(0, -1, 0))); };
  return open.sort((a, b) => Number(stands(b)) - Number(stands(a)));
}

export async function placeBed(bot, name, at) {
  if (dist(bot, at) > 4) await skills.goToPosition(bot, at.x, at.y, at.z, 2);
  const floor = bot.blockAt(at.offset(0, -1, 0));
  if (!solid(floor)) { skills.log(bot, `Cannot place ${name}: there is nothing solid under ${at}.`); return false; }
  for (const [x, z] of bedWays(bot, at)) {
    if (bot.interrupt_code) return false;
    const cells = [at, at.offset(x, 0, z)];
    const me = bot.entity.position.floored();
    if (cells.some((c) => c.equals(me)) || cells.some((c) => c.equals(me.offset(0, 1, 0)))) { // it stands in the way itself
      const side = [];
      for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) for (const dy of [0, 1, -1]) {
        const p = at.offset(dx, dy, dz);
        if (!cells.some((c) => c.x === p.x && c.z === p.z) && free(bot.blockAt(p)) && free(bot.blockAt(p.offset(0, 1, 0))) && solid(bot.blockAt(p.offset(0, -1, 0)))) side.push(p);
      }
      side.sort((a, b) => dist(bot, a) - dist(bot, b));
      if (!side.length) { skills.log(bot, `Cannot place ${name} at ${at}: it stands in that place itself and there is nowhere beside it to stand.`); continue; }
      await skills.goToPosition(bot, side[0].x, side[0].y, side[0].z, 0);
    }
    const item = bot.inventory.items().find((i) => i.name === name); if (!item) return false;
    await bot.equip(item, 'hand');
    await bot.look(Math.atan2(-x, -z), -1.2, true); await wait(150);
    try { await bot._placeBlockWithOptions(floor, new Vec3(0, 1, 0), { swingArm: 'right', forceLook: 'ignore' }); } catch { /* the check below says how it went */ }
    await wait(300);
    if (bot.blockAt(at)?.name === name) { skills.log(bot, `Placed ${name} at ${at}.`); return true; }
  }
  skills.log(bot, `Could not place ${name} at ${at}.`);
  return false;
}
