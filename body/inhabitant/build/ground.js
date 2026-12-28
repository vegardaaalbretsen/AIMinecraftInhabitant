// What somebody has put on a building site already, and where near it there is ground with nothing on it. A home was
// built on top of the chests and beds of three people: they lay one block under its floor, and only the cells of the
// building itself had been looked at (day 7).
import Vec3 from 'vec3';
import { FURNITURE } from '../room.js';
import { isEmpty } from './place.js';

const UNDER = 5; // blocks below the floor that are looked at
const FAR = 40; const STEP = 2;
const MADE = /_planks$|cobblestone|brick|glass|_door$|_stairs$|_slab$|_fence|_wall$|_wool$|polished|^stripped|^torch$|wall_torch|lantern|ladder|_sign$|trapdoor|concrete|_path$/;
const TREE = /leaves|_log$|_wood$|mushroom_block|vine|bamboo|^cactus$/;
const SMALL = /torch$|lantern$|_sign$/;
const known = (bot, b) => bot.inhabitant?.known?.(b) ?? true;

/** Things and built blocks on and under a site that are no part of the design. @param {{x:number[],y:number[],z:number[]}} c what it covers */
export function standingOn(bot, plan, c, floor) {
  const own = new Map([...plan.blocks, ...(plan.foundation ?? []).map((f) => ({ ...f, y: f.top }))].map((b) => [`${b.x},${b.y},${b.z}`, b.block]));
  const base = new Set((plan.foundation ?? []).map((f) => f.block)); const things = []; const built = {}; let count = 0;
  for (let x = c.x[0]; x <= c.x[1]; x++) for (let z = c.z[0]; z <= c.z[1]; z++) for (let y = floor - UNDER; y <= c.y[1]; y++) {
    const b = bot.blockAt(new Vec3(x, y, z)); if (!b || b.name === 'air' || own.get(`${x},${y},${z}`) === b.name || !known(bot, b)) continue;
    if (FURNITURE.test(b.name) && !SMALL.test(b.name)) { if (y < floor && !(/_bed$/.test(b.name) && things.some((t) => t.block === b.name && t.y === y && Math.abs(t.x - x) + Math.abs(t.z - z) === 1))) things.push({ block: b.name, x, y, z }); }
    else if (MADE.test(b.name) && !(y < floor && base.has(b.name))) { count++; built[b.name] = (built[b.name] ?? 0) + 1; }
  }
  return { things, built, count };
}

/** The nearest level places for something that size, nobody's things on them: where its corner would come. Only ground it has seen. */
export function openGround(bot, a, c, n = 3) {
  const tops = new Map();
  const top = (x, z) => {
    const k = `${x},${z}`; if (tops.has(k)) return tops.get(k); let trees = 0; let out = null;
    for (let y = a.y + 14; y >= a.y - 16; y--) {
      const b = bot.blockAt(new Vec3(x, y, z)); if (!b) break;
      if (/water|lava/.test(b.name) || ((MADE.test(b.name) || FURNITURE.test(b.name)) && known(bot, b))) break;
      if (isEmpty(b) || TREE.test(b.name) || b.boundingBox === 'empty') { if (/_log$/.test(b.name)) trees = 1; continue; }
      out = known(bot, b) ? { y, trees } : null; break;
    }
    tops.set(k, out); return out;
  };
  const found = [];
  for (let dx = -FAR; dx <= FAR; dx += STEP) for (let dz = -FAR; dz <= FAR; dz += STEP) {
    let lo = Infinity; let hi = -Infinity; let trees = 0; let ok = true; const ys = [];
    for (let x = c.x[0] - 1; ok && x <= c.x[1] + 1; x++) for (let z = c.z[0] - 1; z <= c.z[1] + 1; z++) {
      const t = top(x + dx, z + dz); if (!t || Math.max(hi, t.y) - Math.min(lo, t.y) > 4) { ok = false; break; }
      lo = Math.min(lo, t.y); hi = Math.max(hi, t.y); trees += t.trees; ys.push(t.y);
    }
    if (!ok) continue; const away = Math.hypot(dx, dz); ys.sort((p, q) => p - q);
    found.push({ x: a.x + dx, y: ys[ys.length >> 1], z: a.z + dz, dx, dz, away: Math.round(away), uneven: hi - lo, trees, cost: away + 5 * (hi - lo) + 2 * trees });
  }
  const out = []; const w = c.x[1] - c.x[0] + 1; const d = c.z[1] - c.z[0] + 1;
  for (const f of found.sort((p, q) => p.cost - q.cost)) { if (out.every((o) => Math.abs(o.dx - f.dx) >= w || Math.abs(o.dz - f.dz) >= d)) out.push(f); if (out.length >= n) break; }
  return out.map(({ dx, dz, cost, ...f }) => f);
}
