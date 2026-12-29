// Felling whole trees. The leaves hide most of a trunk, so `collect` took what showed, the foot and the top, and called
// the rest "no more nearby". A trunk is followed the way a vein of ore is (vein.js): take what shows, look into the gap
// that leaves, go on until nothing more touches it. Nothing is taken that it has not seen by then.
import * as skills from '../src/agent/library/skills.js';
import { inv } from './helpers.js';
import { collectOre } from './vein.js';
import { growsHere } from './build/neighbours.js';

const MOST = 20; // trees in one go

export const isTrunk = (name) => /^(?!stripped_).*_(log|stem)$/.test(name);

export { growsHere };

const MADE = /_planks$|_stairs$|_slab$|glass|_door$|_trapdoor$|_fence$|_fence_gate$|_wall$|bricks$|_bed$/;
const SIDES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
/** Whether a log is part of something built: it, or one of the logs it hangs together with, touches planks, glass, a door or the like. */
export function isBuiltIn(bot, p) {
  const seen = new Set([String(p)]); const todo = [p]; const name = bot.blockAt(p, false)?.name;
  const bare = !growsHere(bot, p); // cobblestone beside a trunk with leaves is what somebody climbed on; beside a bare post it is a wall
  while (todo.length && seen.size < 60) { const at = todo.pop();
    for (const [x, y, z] of SIDES) { const q = at.offset(x, y, z); const n = bot.blockAt(q, false)?.name ?? ''; if (MADE.test(n) || (bare && /cobblestone$/.test(n))) return true; if (n === name && isTrunk(n) && !seen.has(String(q))) { seen.add(String(q)); todo.push(q); } } }
  return false;
}

/** Takes whole trees until it has gained `count` logs. The posts of a building are no trees: one took ten logs out of its neighbour's walls, twice, and never knew. */
export async function fell(bot, name, count = 1, { whole = collectOre, collect = skills.collectBlock } = {}) {
  const from = inv(bot)[name] ?? 0; const got = () => (inv(bot)[name] ?? 0) - from;
  let trees = 0; let left = 0; let loose = 0; const built = new Map();
  while (!bot.interrupt_code && trees < MOST && loose < 200 && (!(trees + loose) || got() < count)) {
    const me = bot.entity.position;
    const all = bot.findBlocks({ matching: (b) => b?.name === name, maxDistance: 64, count: 300 }).sort((a, b) => a.distanceTo(me) - b.distanceTo(me));
    for (const p of all) if (!built.has(String(p)) && isBuiltIn(bot, p)) built.set(String(p), p);
    const near = all.find((p) => !built.has(String(p)));
    if (!near && built.size) break;
    // logs that lie about are taken one at a time, and looked at anew each time: left to go on by itself, `collect` took
    // every post that came in sight on the way, 31 out of a neighbour's walls, and a pillager shot through the gaps
    if (!near) { await collect(bot, name, 1, []); break; }
    if (!growsHere(bot, near)) { const had = got(); await collect(bot, name, 1, [...built.values()]); loose++; if (got() <= had) break; continue; }
    const r = await whole(bot, name, [name], undefined, { leave: [...built.values()] }); // else it goes to the nearest log of all, a post, and gets nothing
    left = r.left_of_vein; if (!r.mined) break;
    trees++;
  }
  const [posts] = built.values(); if (posts) skills.log(bot, `No tree: ${built.size} ${name} in sight belong to something built, and were left standing. \`search\` for ${name} passes those by and looks for a real tree.`);
  return { trees, told: `felled ${trees} ${trees === 1 ? 'tree' : 'trees'}${left ? `; ${left} logs of the last one are still in sight, out of reach` : ''}${posts ? `; ${built.size} ${name} in sight, as at ${posts.x} ${posts.y} ${posts.z}, are part of something somebody built, and were left: no tree, and without them it stands open. \`dig\` takes a single one, if that is meant` : ''}` };
}
