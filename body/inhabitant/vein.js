// Taking a whole vein of ore, the way a player does: mine what shows, look at what that uncovers, and go on until no
// more of it touches the hole. Only ore it has seen counts (bot.findBlocks, see known.js), so nothing hidden is taken.
import * as skills from '../src/agent/library/skills.js';

const key = (p) => `${p.x},${p.y},${p.z}`;
const touching = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y), Math.abs(a.z - b.z)) <= 1;

export const isOreName = (name) => /_ore$/.test(name) || ['coal', 'diamond', 'emerald', 'iron', 'gold', 'lapis_lazuli', 'redstone', 'ancient_debris'].includes(name);

/** The ore block for a name: `diamond`, `deepslate_diamond_ore` -> `diamond_ore`. One vein can run through both kinds of rock. */
export function oreBlock(name) {
  const n = name.replace(/^deepslate_/, '').replace(/^lapis_lazuli/, 'lapis');
  return n.endsWith('_ore') || n === 'ancient_debris' ? n : `${n}_ore`;
}

/** Splits the ore it knows of into the vein that hangs together with `from`, and the rest. */
export function splitVein(from, known) {
  const vein = []; let rest = [...known]; let edge = [...from];
  while (edge.length) {
    const next = rest.filter((p) => edge.some((q) => touching(p, q)));
    rest = rest.filter((p) => !next.includes(p));
    vein.push(...next); edge = next;
  }
  return { vein, rest };
}

/** How many blocks of water stand over a spot, or 0. */
export function waterOver(bot, p) {
  let n = 0; for (let y = 1; y < 40 && /^(water|seagrass|tall_seagrass|kelp|kelp_plant|bubble_column)$/.test(bot.blockAt?.(p.offset(0, y, 0), false)?.name ?? ''); y++) n++;
  return n;
}

/** @param {string[]} types the blocks that count as this ore. Without a count it takes the whole vein. `leave`: spots that are none of it (posts of a building beside a tree). */
export async function collectOre(bot, name, types, count, { collect = skills.collectBlock, goTo = skills.goToPosition, leave = [] } = {}) {
  const not = new Set(leave.map(key));
  const look = () => bot.findBlocks({ matching: (b) => !!b && types.includes(b.name), maxDistance: 32, count: 200 }).filter((p) => !not.has(key(p)));
  const first = look().sort((a, b) => a.distanceTo(bot.entity.position) - b.distanceTo(bot.entity.position))[0];
  if (!first) { await collect(bot, name, count ?? 1); return { mined: 0, left_of_vein: 0 }; }
  const seen = new Map([[key(first), first]]); // every block of the vein so far, also those that are gone
  let { vein, rest } = splitVein([first], look());
  let mined = 0;
  const holes = []; // where ore was, newest last, not looked into yet
  for (let round = 0; round < 40 && vein.length && !bot.interrupt_code; round++) {
    for (const p of vein) seen.set(key(p), p);
    // with a count it keeps to what was asked; ores that drop several items each may reach it early
    await collect(bot, name, count ?? vein.length, count ? (leave.length ? leave : null) : [...rest, ...leave]);
    const was = vein;
    ({ vein, rest } = splitVein([...seen.values()], look()));
    const gone = was.filter((p) => !vein.some((q) => key(q) === key(p)));
    mined += gone.length; holes.push(...gone);
    if (count || !gone.length) break; // as many as asked, or it cannot get at what is left
    // Nothing more shows from here. Step up to the holes and look into them before calling the vein done.
    while (!vein.length && holes.length && !bot.interrupt_code) {
      const p = holes.pop();
      await goTo(bot, p.x, p.y, p.z, 1);
      ({ vein, rest } = splitVein([...seen.values()], look()));
    }
  }
  const wet = vein.length ? waterOver(bot, vein[0]) : 0;
  return { mined, left_of_vein: vein.length, ...(wet ? { under_water: { x: vein[0].x, y: vein[0].y, z: vein[0].z, deep: wet } } : {}) };
}
