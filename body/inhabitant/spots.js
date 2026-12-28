// Where a piece of furniture has room, as anybody sees who looks round a room. "Something is there already" alone sent
// them digging holes in their own floor and wall for the bed to lie in (days 7 and 8), where nobody can sleep.
import Vec3 from 'vec3';
import { isEmpty } from './build/place.js';

const WAYS = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const HEAD = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] };
export const NEEDS_ROOM = /_bed$|^(trapped_)?chest$|^barrel$|furnace$|^smoker$|^crafting_table$/;
const free = (b) => !!b && isEmpty(b) && !/water|lava/.test(b.name);
const solid = (b) => b?.boundingBox === 'block';
/** A whole block: a sleeper would be stuck in it, and the lid of a chest cannot open against it. Glass, slabs and stairs are none. */
const whole = (b) => solid(b) && !b.transparent && !/glass|leaves|slab|stairs|_bed$|chest$|door$/.test(b.name);

/** The directions in which the other half of a bed has room, the air above both halves free. */
export function bedWays(bot, at) {
  const over = (p) => !whole(bot.blockAt(p.offset(0, 1, 0)));
  if (!over(at)) return [];
  const open = WAYS.filter(([x, z]) => { const p = at.offset(x, 0, z); return free(bot.blockAt(p)) && over(p); });
  const stands = ([x, z]) => { const p = at.offset(-x, 0, -z); return free(bot.blockAt(p)) && free(bot.blockAt(p.offset(0, 1, 0))) && solid(bot.blockAt(p.offset(0, -1, 0))); };
  return open.sort((a, b) => Number(stands(b)) - Number(stands(a)));
}

/** What lies right on top of a bed, so that nobody can sleep in it, or null. Either half counts. @returns {{name:string, x:number, y:number, z:number}|null} */
export function overBed(blockAt, bed) {
  const at = new Vec3(bed.x, bed.y, bed.z); const b = blockAt(at); const p = b?.getProperties?.() ?? {}; const v = HEAD[p.facing];
  const other = v ? at.offset(p.part === 'head' ? -v[0] : v[0], 0, p.part === 'head' ? -v[1] : v[1]) : WAYS.map(([x, z]) => at.offset(x, 0, z)).find((q) => blockAt(q)?.name === b?.name);
  for (const q of [at, other]) { if (!q) continue; const o = q.offset(0, 1, 0); const t = blockAt(o); if (whole(t)) return { name: t.name, x: o.x, y: o.y, z: o.z }; }
  return null;
}

const fits = (bot, name, p) => free(bot.blockAt(p)) && solid(bot.blockAt(p.offset(0, -1, 0))) && (name.endsWith('_bed') ? bedWays(bot, p).length > 0 : !/chest$/.test(name) || !whole(bot.blockAt(p.offset(0, 1, 0))));

/** The nearest spots round a place where it could stand, those under a roof first. Only what it has seen. */
export function roomFor(bot, name, at, n = 3) {
  const known = (p) => { const b = bot.blockAt(p.offset(0, -1, 0)); return b && (bot.inhabitant?.known?.(b) ?? true); };
  const door = (p) => WAYS.some(([x, z]) => /_door$/.test(bot.blockAt(p.offset(x, 0, z))?.name ?? '')); // there one walks in
  const roof = (p) => { for (let h = 1; h <= 8; h++) if (whole(bot.blockAt(p.offset(0, h, 0)))) return true; return false; };
  const out = [];
  for (let x = -5; x <= 5; x++) for (let z = -5; z <= 5; z++) for (let y = -2; y <= 2; y++) {
    const p = at.offset(x, y, z); if (fits(bot, name, p) && known(p) && !door(p)) out.push({ p, roof: roof(p), d: Math.hypot(x, z) + 2 * Math.abs(y) });
  }
  return out.sort((a, b) => Number(b.roof) - Number(a.roof) || a.d - b.d).slice(0, n).map(({ p, roof: r }) => ({ x: p.x, y: p.y, z: p.z, roof: r }));
}

/** The same in words, for a refusal. */
export function roomWords(bot, name, at) {
  const s = roomFor(bot, name, at);
  return s.length ? `; standing free on the floor a ${name} has room at ${s.map((p) => `${p.x} ${p.y} ${p.z}${p.roof ? ' (under a roof)' : ' (under the open sky)'}`).join(', ')}` : `; nowhere within 5 blocks has it seen room for a ${name}`;
}

/** Every bed, table, chest and furnace in sight, one by one, with what lies on a bed. @param {{name:string,x:number,y:number,z:number,distance:number}[]} seen */
export function furnitureOf(blockAt, seen) {
  const out = [];
  for (const { name, x, y, z, distance } of [...seen].sort((a, b) => a.distance - b.distance)) {
    if (!NEEDS_ROOM.test(name)) continue;
    const bed = name.endsWith('_bed'); const p = bed ? blockAt(new Vec3(x, y, z))?.getProperties?.() ?? {} : {};
    if (bed && out.some((o) => o.name === name && o.y === y && (HEAD[p.facing] ? o.other === `${x},${z}` : Math.abs(o.x - x) + Math.abs(o.z - z) === 1))) continue; // its other half
    const v = HEAD[p.facing]; const s = p.part === 'head' ? -1 : 1; const over = bed ? overBed(blockAt, { x, y, z }) : null;
    out.push({ name, x, y, z, distance: Math.round(distance * 10) / 10, ...(v ? { other: `${x + s * v[0]},${z + s * v[1]}` } : {}), ...(over ? { over } : {}) });
    if (out.length >= 14) break;
  }
  return out.map(({ other: _, ...o }) => o);
}
