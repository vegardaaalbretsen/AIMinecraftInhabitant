// Whose walls are these? Loose cobblestone is what pillars and plugs are made of, and clearing a plot took it all, also out of
// the wall of the building next door: one cleared hers five times in a night, and each time her neighbour went looking for the
// stones that were gone. A wall is told by what it hangs together with: worked blocks, many of them, that it did not put there itself.
import Vec3 from 'vec3';
import { isEmpty, matches } from './place.js';

const WORKED = /_planks$|brick|glass|_door$|_stairs$|_slab$|_fence(_gate)?$|_wall$|polished|^stripped|^smooth_|trapdoor|concrete/;
const PLAIN = /cobblestone$|_log$/;
const FEW = 12; // fewer worked blocks than this in one piece are no building yet
const ROUND = 14; const MOST = 4000;
const SIDES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

/** Whether a log is part of a tree and not of something built: leaves (or what a huge fungus has) touch the trunk it is in. */
export function growsHere(bot, p) {
  for (let y = -2; y <= 12; y++) for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) if (/_leaves$|wart_block$/.test(bot.blockAt(p.offset(x, y, z), false)?.name ?? '')) return true;
  return false;
}

/** Blocks of buildings that it has not built itself, on a piece of land. @returns {{cells:Set<string>, count:number, x:number[], y:number[], z:number[]}|null} what lies on it, and how far those buildings reach in all */
export function othersWalls(bot, { x0, x1, z0, z1, y }) {
  const own = (b) => !!bot.inhabitant?.leftovers?.isOwn?.(b); const seen = new Set(); const cells = new Set(); const reach = { x: [Infinity, -Infinity], y: [Infinity, -Infinity], z: [Infinity, -Infinity] };
  const part = (v) => { const b = bot.blockAt(v, false); if (!b || isEmpty(b) || own(b)) return null; return WORKED.test(b.name) ? 'worked' : PLAIN.test(b.name) && !(/_log$/.test(b.name) && growsHere(bot, v)) ? 'plain' : null; };
  const inside = (v) => v.x >= x0 && v.x <= x1 && v.z >= z0 && v.z <= z1;
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) for (let h = y + 1; h <= y + 12; h++) {
    const from = new Vec3(x, h, z); if (seen.has(`${from}`) || !part(from)) continue;
    const todo = [from]; const all = []; let worked = 0; seen.add(`${from}`);
    while (todo.length && all.length < MOST) {
      const v = todo.pop(); all.push(v); if (part(v) === 'worked') worked++;
      for (const [a, b, c] of SIDES) { const n = v.offset(a, b, c); const k = `${n}`; if (seen.has(k) || n.x < x0 - ROUND || n.x > x1 + ROUND || n.z < z0 - ROUND || n.z > z1 + ROUND || n.y < y - 1 || !part(n)) continue; seen.add(k); todo.push(n); }
    }
    if (worked < FEW) continue;
    for (const v of all) { for (const k of ['x', 'y', 'z']) reach[k] = [Math.min(reach[k][0], v[k]), Math.max(reach[k][1], v[k])]; if (inside(v) && v.y >= y) cells.add(`${v.x},${v.y},${v.z}`); }
  }
  return cells.size ? { cells, count: cells.size, ...reach } : null;
}

/** Of somebody else's building, what this design would take down: a block of theirs where it wants another one, or room. */
export function theirsInWay(bot, plan, others) {
  if (!others) return 0; const at = (s) => bot.blockAt(new Vec3(s.x, s.y, s.z), false); const is = (s) => others.cells.has(`${s.x},${s.y},${s.z}`);
  return new Set([...plan.blocks.filter((b) => is(b) && !matches(at(b), b)), ...plan.air.filter(is)].map((s) => `${s.x},${s.y},${s.z}`)).size;
}

export const wallWords = (o) => `${o.count} blocks there are part of a building it did not put up itself, which reaches from x ${o.x.join(' to ')}, y ${o.y.join(' to ')}, z ${o.z.join(' to ')}`;
