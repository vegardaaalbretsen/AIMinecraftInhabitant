// Closing itself in, as one action. The reflexes could do this all along (Mindcraft's digIn); the Planner had to dig and
// place block by block, and left the hole open more often than not. Whether and when to do it stays the Planner's choice.
import * as skills from '../src/agent/library/skills.js';
import Vec3 from 'vec3';
import { inv } from './helpers.js';
import { closeRoom, lacks } from './closing.js';
import { spot } from './prospect.js';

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

const sized = (a) => ['width', 'length', 'height', 'down', 'block', 'door'].some((k) => a[k] != null && a[k] !== '');

async function shelter(bot, a) {
  if (sized(a)) {
    const r = await closeRoom(bot, a); a._closed = r.closed; const p = spot(bot);
    if (!r.closed) skills.log(bot, `Not closed in: ${r.why ?? 'stopped'}.`);
    return { ended: r.closed ? 'closed in' : 'not closed in', floor: r.floor, blocks_placed: r.placed, told: r.closed ? `closed in, in a room with ${r.floor} blocks of floor, at ${p.x} ${p.y} ${p.z}` : `not closed in: ${r.why ?? 'stopped'}` };
  }
  a._closed = await skills.digIn(bot, { cell_indoors: a.on_purpose === 'yes' });
  if (!a._closed && !bot.interrupt_code && soil(bot) < ENOUGH) {
    await skills.collectBlock(bot, 'dirt', ENOUGH - soil(bot));
    if (!bot.interrupt_code) a._closed = await skills.digIn(bot, { cell_indoors: a.on_purpose === 'yes' });
  }
  const tried = [bot.entity.position.floored()];
  while (!a._closed && !bot.interrupt_code && tried.length <= 3 && (await toGoodSpot(bot, tried))) a._closed = await skills.digIn(bot, { cell_indoors: a.on_purpose === 'yes' });
  if (!a._closed) { skills.log(bot, `Not closed in: it carries ${soil(bot)} dirt, and this spot may be uneven, wet or too hard to dig.`); return { ended: 'not closed in' }; }
  const ended = 'closed in';
  const p = bot.entity.position.floored();
  return { ended, told: `${ended}, at ${p.x} ${p.y} ${p.z}` };
}

/** Indoors, in a building of its own, the building is the shelter: what is open in it is closed, and no cell is put up in the middle of the floor. */
function athome(bot) {
  const gone = bot.inhabitant.leftovers.gone().filter((g) => g.distance <= 24);
  return `a place that is no building of its own: it is indoors already, and this building is its shelter${gone.length ? `. ${gone.length} blocks are gone from it (${gone.slice(0, 4).map((g) => `${g.block} at ${g.x} ${g.y} ${g.z}`).join('; ')}): mend puts them back` : ', whole as far as it built it, with the door shut'}. on_purpose yes closes a cell here all the same`;
}

export const SHELTER_SKILLS = {
  shelter: {
    description: 'Close off the place where it stands, so that nothing can reach it, in a size and shape of its own choosing. width (east to west, 1 to 7), length (north to south, 1 to 7) and height (2 to 4) are the room inside; down (0 to 4) is how many blocks it goes into the ground first; block is what the gaps are filled with (several names with commas between; anything plain it carries if left out); door is the side (north, south, east or west) on which a door it carries is set. Walls, rock and roof that stand there already are used, and only the gaps are filled: a stretch of cave, a hut without its roof and a spot on open ground can all be closed this way. 1 wide is room to stand; 3 by 3 is room to walk, sleep and work, and takes about 45 blocks on open ground and few in a cave. With nothing given it is the quickest of all, a cell just big enough to stand in, of 5 to 10 dirt, for when something is at its heels. Without a door one comes out with go_to any place, which digs a way.',
    args: { width: 'number?', length: 'number?', height: 'number?', down: 'number?', block: 'string?', door: 'string?', on_purpose: 'string?' },
    timeout_s: 300, retry_when: ['inventory', 'place'],
    needs: (bot, a) => (a.on_purpose !== 'yes' && bot.inhabitant?.leftovers?.indoors?.() ? [athome(bot)] : bot.entity.isInWater ? ['dry ground to stand on'] : sized(a) ? lacks(bot, a) : []),
    run: shelter,
    done: (_bot, a) => a._closed === true,
  },
};
