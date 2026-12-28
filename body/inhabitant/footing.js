// Where the ground can be gone down into, as anybody sees who looks round before digging: which way runs into the lake,
// which way the slope falls off. It says how the land lies and chooses nothing.
//
// Of 90 stretches people dug in a direction of their own, over 50 ended after no blocks in the sea or in open air. Only
// the ready-made quarry looked for firm ground first, so everybody went back to it, and to its one shape.
//
// Fair play: only the surface is read, what has air right over it. Water under the ground stays unknown.
import Vec3 from 'vec3';
import { DIRS, lookForGround, dryGround, spot, buried } from './prospect.js';

export const REACH = 12;   // columns looked at in each direction
const APART = 6;           // blocks between two places that are both told
const PLACES = 4;
const OPEN = /^(air|cave_air|void_air|snow|vine|torch|wall_torch|\w*(grass|fern|flower|leaves|sapling|bush|litter))$|^(poppy|dandelion|lily_of_the_valley|cornflower|azure_bluet|oxeye_daisy|allium|brown_mushroom|red_mushroom|sweet_berry_bush|leaf_litter)$/;

/** The top of the ground in a column, seen from above: {y, name}, or null when it is not known. */
function top(blockAt, x, y, z) {
  for (let h = y + 5; h >= y - REACH - 2; h--) { const b = blockAt(new Vec3(x, h, z)); if (!b) return null; if (!OPEN.test(b.name) && !/_log$/.test(b.name)) return { y: h, name: b.name }; }
  return { y: -Infinity, name: 'air' };
}

/**
 * Stairs down from here, one block a step, each way: how many steps the land lies over them, and what comes then.
 * @param {(p:any)=>any} blockAt @param {{x:number,y:number,z:number}} p where the feet stand
 * @returns {Record<string,{free:number, then:string|null}>}
 */
export function waysDown(blockAt, p) {
  const out = {};
  for (const [name, d] of Object.entries(DIRS)) {
    let free = 0; let then = null;
    while (free < REACH && !then) {
      const i = free + 1; const x = p.x + d[0] * i; const z = p.z + d[1] * i; const t = top(blockAt, x, p.y, z);
      if (!t) break;
      const beside = [-1, 1].map((s) => top(blockAt, x - d[1] * s, p.y, z + d[0] * s)).find((s) => s && /water|lava|ice$/.test(s.name));
      if (/water|lava|ice$/.test(t.name)) then = t.name; else if (beside) then = beside.name; else if (t.y < p.y - i - 1) then = 'a drop'; else free++;
    }
    out[name] = { free, then };
  }
  return out;
}

/** Here, unless it is inside the ground already, and a few other places in sight with dry ground, the nearest first. */
export function placesToDig(bot) {
  const me = spot(bot); if (buried(bot, me)) return [];
  const blockAt = (p) => bot.blockAt(p, false); const best = (w) => Math.max(...Object.values(w).map((v) => v.free));
  const out = [{ here: true, x: me.x, y: me.y, z: me.z, distance: 0, ways: waysDown(blockAt, me) }]; let looked = 0;
  for (const p of lookForGround(bot).sort((a, b) => a.distanceTo(me) - b.distanceTo(me))) {
    if (out.length > PLACES || looked > 40) break;
    if (out.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < APART)) continue;
    looked++; if (!dryGround(bot, p)) continue;
    const ways = waysDown(blockAt, p); if (best(ways) < 8) continue; // no better than the shore
    out.push({ x: p.x, y: p.y, z: p.z, distance: Math.round(p.distanceTo(me)), ways });
  }
  return out;
}
