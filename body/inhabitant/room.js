// What stands round its bed: is it a room, or a bed in the open? The same things anybody sees who stands at home and
// looks round: whether there is a roof, on which sides one can walk in, what the walls are made of, and which of its
// things stand in it. Facts only; what to think of them is the mind's.
import Vec3 from 'vec3';
import { isEmpty } from './build/place.js';
import { overBed } from './spots.js';

const FAR = 9; const DOWN = 4; const UP = 6; // blocks: how far a room can reach from the bed
const SKY = 24;
export const FURNITURE = /(^|_)(chest|barrel|furnace|smoker|crafting_table|bed|torch|lantern|campfire|anvil|sign|smithing_table|cartography_table|enchanting_table|shulker_box|composter|loom|lectern|stonecutter|grindstone|cauldron|bookshelf|brewing_stand)$/;
const SMALL = /torch$|lantern$|_sign$/; // stands in a room, but nobody would miss it from a list
const SIDES = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] };
const key = (p) => `${p.x},${p.y},${p.z}`;

/**
 * @param {(p:any)=>any} blockAt @param {{x:number,y:number,z:number}} bed
 * @param {{x:number,y:number,z:number}[]} [things] where furniture stands that it has seen
 * @returns {{loaded:boolean, gone?:boolean, closed?:boolean, roof?:boolean, open_sides?:string[], goes_on?:boolean, floor?:number, door?:boolean, walls?:Record<string,number>, inside?:any[], outside?:any[]}}
 */
export function roomAround(blockAt, bed, things = []) {
  const at = (x, y, z) => blockAt(new Vec3(x, y, z));
  const b0 = at(bed.x, bed.y, bed.z);
  if (!b0) return { loaded: false };
  if (!/_bed$/.test(b0.name)) return { loaded: true, gone: true };
  const open = (b) => !!b && (isEmpty(b) || /_bed$/.test(b.name) || (b.boundingBox === 'empty' && !/door|gate/.test(b.name)));
  const covered = (x, y, z) => { for (let h = 1; h <= SKY; h++) { const b = at(x, y + h, z); if (b && !open(b)) return true; } return false; };

  const cells = new Set([key(bed)]); const queue = [{ x: bed.x, y: bed.y, z: bed.z }]; const shell = new Map();
  let sky = false; let goesOn = false;
  while (queue.length) {
    const c = queue.pop();
    if (!sky && !covered(c.x, c.y, c.z)) sky = true;
    for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0]]) {
      const n = { x: c.x + dx, y: c.y + dy, z: c.z + dz }; const k = key(n);
      if (cells.has(k) || shell.has(k)) continue;
      const b = at(n.x, n.y, n.z);
      if (!open(b)) { if (b) shell.set(k, { ...n, name: b.name, wall: dy === 0 }); continue; }
      if (Math.abs(n.x - bed.x) > FAR || Math.abs(n.z - bed.z) > FAR || n.y - bed.y > UP || bed.y - n.y > DOWN) { goesOn = true; continue; }
      cells.add(k); queue.push(n);
    }
  }
  const closed = !sky;
  const openSides = Object.entries(SIDES).filter(([, [dx, dz]]) => {
    for (let i = 1; i <= FAR; i++) if (!open(at(bed.x + dx * i, bed.y, bed.z + dz * i)) || !open(at(bed.x + dx * i, bed.y + 1, bed.z + dz * i))) return false;
    return true;
  }).map(([k]) => k);
  const walls = {}; let door = false;
  if (closed) for (const s of shell.values()) { if (/_door$/.test(s.name)) door = true; else if (s.wall && !FURNITURE.test(s.name)) walls[s.name] = (walls[s.name] ?? 0) + 1; }
  const inside = []; const outside = []; const told = new Set();
  for (const t of things) {
    const b = at(t.x, t.y, t.z); const k = key(t);
    if (!b || told.has(k) || !FURNITURE.test(b.name) || SMALL.test(b.name) || /_bed$/.test(b.name)) continue;
    told.add(k);
    const e = { block: b.name, x: t.x, y: t.y, z: t.z };
    if (closed && (cells.has(k) || shell.has(k))) inside.push(e); else outside.push({ ...e, covered: covered(t.x, t.y, t.z) });
  }
  const order = (a, b) => key(a).localeCompare(key(b));
  const floor = new Set([...cells].filter((k) => { const [x, y, z] = k.split(',').map(Number); const under = shell.get(`${x},${y - 1},${z}`); return under && !FURNITURE.test(under.name); }).map((k) => k.split(',').filter((_, i) => i !== 1).join())).size;
  const over = overBed(blockAt, bed);
  return { loaded: true, closed, ...(over ? { over } : {}), roof: covered(bed.x, bed.y, bed.z), open_sides: openSides, goes_on: goesOn, floor, door, walls, inside: inside.sort(order), outside: outside.sort(order) };
}

/** The request the mind makes. Only things it has seen are named: bot.findBlocks knows no others. */
export function room(bot, bed) {
  const things = bot.findBlocks({ point: new Vec3(bed.x, bed.y, bed.z), matching: (b) => !!b && FURNITURE.test(b.name), maxDistance: 14, count: 60 });
  return roomAround((p) => bot.blockAt(p, false), bed, things.filter((t) => Math.abs(t.y - bed.y) <= 5));
}
