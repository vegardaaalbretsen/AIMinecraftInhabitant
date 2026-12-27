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

/** Takes whole trees until it has gained `count` logs. */
export async function fell(bot, name, count = 1, { whole = collectOre, collect = skills.collectBlock } = {}) {
  const from = inv(bot)[name] ?? 0; const got = () => (inv(bot)[name] ?? 0) - from;
  let trees = 0; let left = 0;
  while (!bot.interrupt_code && trees < MOST && (!trees || got() < count)) {
    const me = bot.entity.position;
    const near = bot.findBlocks({ matching: (b) => b?.name === name, maxDistance: 32, count: 200 }).sort((a, b) => a.distanceTo(me) - b.distanceTo(me))[0];
    if (!near || !growsHere(bot, near)) { await collect(bot, name, Math.max(1, count - got())); break; }
    const r = await whole(bot, name, [name], undefined);
    left = r.left_of_vein; if (!r.mined) break;
    trees++;
  }
  return { trees, told: `felled ${trees} ${trees === 1 ? 'tree' : 'trees'}${left ? `; ${left} logs of the last one are still in sight, out of reach` : ''}` };
}
