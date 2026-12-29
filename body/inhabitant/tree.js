// Felling whole trees. The leaves hide most of a trunk, so `collect` took what showed, the foot and the top, and called
// the rest "no more nearby". A trunk is followed the way a vein of ore is (vein.js): take what shows, look into the gap
// that leaves, go on until nothing more touches it. Nothing is taken that it has not seen by then.
import * as skills from '../src/agent/library/skills.js';
import { inv } from './helpers.js';
import { collectOre } from './vein.js';

const MOST = 20; // trees in one go

export const isTrunk = (name) => /^(?!stripped_).*_(log|stem)$/.test(name);

/** Whether a log is part of a tree and not of something built: leaves (or what a huge fungus has) touch the trunk it is in. */
export function growsHere(bot, p) {
  for (let y = -2; y <= 12; y++) for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) if (/_leaves$|wart_block$/.test(bot.blockAt(p.offset(x, y, z), false)?.name ?? '')) return true;
  return false;
}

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
  let trees = 0; let left = 0; const built = new Map();
  while (!bot.interrupt_code && trees < MOST && (!trees || got() < count)) {
    const me = bot.entity.position;
    const all = bot.findBlocks({ matching: (b) => b?.name === name, maxDistance: 32, count: 200 }).sort((a, b) => a.distanceTo(me) - b.distanceTo(me));
    for (const p of all) if (!built.has(String(p)) && isBuiltIn(bot, p)) built.set(String(p), p);
    const near = all.find((p) => !built.has(String(p)));
    if (!near && built.size) break;
    if (!near || !growsHere(bot, near)) { await collect(bot, name, Math.max(1, count - got()), [...built.values()]); break; }
    const r = await whole(bot, name, [name], undefined, { leave: [...built.values()] }); // else it goes to the nearest log of all, a post, and gets nothing
    left = r.left_of_vein; if (!r.mined) break;
    trees++;
  }
  const [posts] = built.values(); if (posts) skills.log(bot, `No tree: ${built.size} ${name} in sight belong to something built, and were left standing. \`search\` for ${name} passes those by and looks for a real tree.`);
  return { trees, told: `felled ${trees} ${trees === 1 ? 'tree' : 'trees'}${left ? `; ${left} logs of the last one are still in sight, out of reach` : ''}${posts ? `; ${built.size} ${name} in sight, as at ${posts.x} ${posts.y} ${posts.z}, are part of something somebody built, and were left: no tree, and without them it stands open. \`dig\` takes a single one, if that is meant` : ''}` };
}
