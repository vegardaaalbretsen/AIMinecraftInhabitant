// Working while closed in. Mindcraft puts a furnace or a table down in the nearest free space, which for someone in a hole
// is outside: it dug its way out, at night, to cook. Here the thing goes into the wall instead, and a way down starts
// under its feet, so the cell stays closed.
import * as skills from '../src/agent/library/skills.js';
import { inv } from './helpers.js';

const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const FULL = /^(dirt|grass_block|podzol|coarse_dirt|rooted_dirt|mycelium|clay|mud|packed_mud|snow_block|gravel|sand|cobblestone|cobbled_deepslate|stone|deepslate|andesite|diorite|granite|tuff|calcite|sandstone|netherrack|basalt|blackstone)$/;
const PLUG = ['dirt', 'cobblestone', 'cobbled_deepslate', 'andesite', 'diorite', 'granite', 'tuff', 'netherrack'];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const cellOf = (bot) => bot.entity.position.offset(0, 0.01, 0).floored();

/** A block in the wall of its cell that can be taken out without opening the cell: solid behind, above, below and beside. Or null. */
export function niche(bot, cell) {
  const solid = (p) => bot.blockAt(p, false)?.boundingBox === 'block';
  for (const y of [0, 1]) for (const [x, z] of SIDES) {
    const p = cell.offset(x, y, z);
    if (!FULL.test(bot.blockAt(p, false)?.name ?? '')) continue;
    const round = [p.offset(0, 1, 0), p.offset(0, -1, 0), ...SIDES.filter(([i, k]) => i !== -x || k !== -z).map(([i, k]) => p.offset(i, 0, k))];
    if (round.every(solid)) return p;
  }
  return null;
}

/** Puts a block into a niche, against its back wall. Mindcraft's placeBlock first steps away from a spot this near: out through the wall. */
async function setInto(bot, name, p, me) {
  const it = bot.inventory.items().find((i) => i.name === name); if (!it) return false;
  await bot.equip(it, 'hand');
  const out = p.minus(me); out.y = 0;
  try { await bot.placeBlock(bot.blockAt(p.plus(out)), out.scaled(-1)); } catch (e) { skills.log(bot, `Could not set the ${name} into the wall: ${e.message}`); }
  return bot.blockAt(p, false)?.name === name;
}

/** What it sets down only to work at goes back into its pockets afterwards: benches stood about all over the hills. */
async function andTakeUp(bot, name, work) {
  let set = null; const seen = (_old, b) => { if (b?.name === name) set = b.position.clone(); }; bot.on('blockPlaced', seen); const had = inv(bot)[name] ?? 0; let out;
  try { return (out = await work()); } finally {
    bot.off('blockPlaced', seen); const stands = () => set && bot.blockAt(set, false)?.name === name;
    if (had && !out?.told && !bot.interrupt_code && stands() && (name !== 'furnace' || Object.keys(inv(bot)).some((n) => n.endsWith('_pickaxe')))) {
      try { await skills.breakBlockAt(bot, set.x, set.y, set.z); for (let i = 0; i < 8 && (inv(bot)[name] ?? 0) < had; i++) await wait(150); if ((inv(bot)[name] ?? 0) < had) await skills.pickupNearbyItems(bot); } catch { /* it is told below */ }
    }
    if (stands()) skills.log(bot, `The ${name} it set down still stands at ${set.x} ${set.y} ${set.z}.`);
  }
}

/**
 * Runs `work` with a table or furnace in reach. Closed in, and with none in reach, it sets the one it carries into the
 * wall, and takes it back afterwards. Anywhere else `work` runs as it is.
 */
export async function withStation(bot, name, work) {
  if (!skills.isSheltered(bot)) return andTakeUp(bot, name, work);
  const me = cellOf(bot);
  if (bot.findBlocks({ matching: (b) => b?.name === name, maxDistance: 3, count: 1 }).length) return work();
  const p = inv(bot)[name] ? niche(bot, me) : null;
  if (!p) { skills.log(bot, `Closed in here, with no ${name} in reach${inv(bot)[name] ? ' and no wall thick enough to set one into' : ''}. Not opened for it.`); return false; }
  if (!(await skills.breakBlockAt(bot, p.x, p.y, p.z)) || !(await setInto(bot, name, p, me))) return false;
  let out; try { return (out = await work()); } finally {
    // a furnace breaks without a pickaxe, but drops nothing: then it stays; and it stays when something was left to burn in it
    const left = !!out?.told || name === 'furnace' && !Object.keys(inv(bot)).some((n) => n.endsWith('_pickaxe'));
    if (!left && !bot.interrupt_code && bot.blockAt(p, false)?.name === name) {
      try { await skills.breakBlockAt(bot, p.x, p.y, p.z); await wait(900);
        const plug = PLUG.find((n) => inv(bot)[n]); // the wall whole again: with a hole in it, it is not closed in for the next piece of work
        if (plug) await setInto(bot, plug, p, me);
      } catch { /* it stays in the wall */ }
    }
    if (!inv(bot)[name]) skills.log(bot, `The ${name} is still at ${p.x} ${p.y} ${p.z}.`);
  }
}

/** Goes down under its own feet, the roof staying closed above it, until stairs can start inside the ground. */
export async function sink(bot, deep = 3) {
  for (let i = 0; i < deep && !bot.interrupt_code; i++) {
    const me = cellOf(bot); const under = me.offset(0, -1, 0);
    if (!FULL.test(bot.blockAt(under, false)?.name ?? '')) return i > 0;
    if (!(await skills.breakBlockAt(bot, under.x, under.y, under.z))) return i > 0;
    for (let t = 0; t < 30 && !(bot.entity.onGround && cellOf(bot).y < me.y); t++) await wait(50);
    if (cellOf(bot).y >= me.y) return i > 0;
  }
  return !bot.interrupt_code;
}
