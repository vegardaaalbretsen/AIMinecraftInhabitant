// What is possible where it stands, as any player sees at a glance: whether the space it is in is closed off, what the
// crafting book offers for what it carries, and which ore it has seen and left. Facts only; what it does is its choice.
import Vec3 from 'vec3';
import * as mc from '../src/utils/mcdata.js';

const MOST = 600; // cells: anything larger is not a room or a tunnel of its own but the open, or a cave
const SIDES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

/**
 * The closed space it stands in, or null when it is open, runs on into the unseen or is too large to tell.
 * @param {(p:any)=>any} blockAt @param {any} me the cell of its feet @param {(p:any)=>boolean} [seen] @returns {{cells:number}|null}
 */
export function closedSpace(blockAt, me, seen = () => true) {
  const open = (b) => b && b.boundingBox === 'empty';
  const from = new Vec3(me.x, me.y, me.z); if (!open(blockAt(from))) return null;
  const done = new Set([`${from}`]); const next = [from];
  while (next.length) {
    const p = next.pop();
    for (const [x, y, z] of SIDES) {
      const q = p.offset(x, y, z); const k = `${q}`; if (done.has(k)) continue;
      const b = blockAt(q); if (!b) return null;
      if (!open(b)) continue;
      if (!seen(q)) return null; // the open is far larger than the most it looks at
      done.add(k); next.push(q); if (done.size > MOST) return null;
    }
  }
  return { cells: done.size };
}

let last = { key: null, value: null };
/** What the crafting book shows for what it carries, and what a furnace would take. */
export function makeable(bot, { table, furnace }) {
  const carried = bot.inventory.items().map((i) => `${i.name}x${i.count}`).sort().join();
  const key = `${carried}|${table}|${furnace}`; if (last.key === key) return last.value;
  const craft = []; const at_table = [];
  for (const it of Object.values(bot.registry.items)) {
    if (!bot.registry.recipes[it.id]?.length) continue;
    if (bot.recipesFor(it.id, null, 1, null).length) craft.push(it.name); else if (bot.recipesFor(it.id, null, 1, true).length) at_table.push(it.name);
  }
  const smelt = [...new Set(bot.inventory.items().map((i) => i.name))].filter((n) => mc.isSmeltable(n));
  last = { key, value: { craft, at_table, table, smelt, furnace, fuel: !!mc.getSmeltingFuel(bot) } };
  return last.value;
}

/** Ore it has seen and not taken, the nearest of each kind. Only what it remembers (known.js). */
export function oreLeft(bot, far = 64) {
  const out = {};
  for (const { x, y, z, name: n } of bot.inhabitant.remembered(/_ore$|^ancient_debris$/, far)) {
    const p = new Vec3(x, y, z); const b = bot.blockAt(p, false); if (b && b.name !== n) continue; // it is gone
    const d = Math.round(p.distanceTo(bot.entity.position));
    const e = (out[n] ??= { count: 0, distance: Infinity }); e.count++; if (d < e.distance) Object.assign(e, { x: p.x, y: p.y, z: p.z, distance: d });
  }
  return out;
}
