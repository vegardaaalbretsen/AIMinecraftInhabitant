// A closed room of a size of its own choosing, made out of what is there: walls, rock and ground that stand already
// count, and only the gaps are filled. One rule for a gap in a cave, a hut without its roof and a cell on open ground.
import Vec3 from 'vec3';
import * as skills from '../src/agent/library/skills.js';
import { inv } from './helpers.js';
import { isEmpty, placeOriented, REACH } from './build/place.js';
import { GROUND, PLUG, clear, spot } from './prospect.js';
import { FURNITURE } from './room.js';

const SIDES = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0]];
const LOOKS = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] };
const PLANKS = /_planks$/;
const between = (n, lo, hi, other) => Math.min(hi, Math.max(lo, Math.round(n ?? other)));
const stands = (b) => b?.boundingBox === 'block';
export const sizeOf = (a) => ({ width: between(a.width, 1, 7, 1), length: between(a.length, 1, 7, 1), height: between(a.height, 2, 4, 2), down: between(a.down, 0, 4, 0) });

/** One place of the room: what of it is open, what has to be dug and which gaps are left round it. */
function measure(blockAt, me, x0, z0, { width, length, height, down }) {
  const y0 = me.y - down; const inside = (x, y, z) => x >= x0 && x < x0 + width && z >= z0 && z < z0 + length && y >= y0 && y < y0 + height;
  const at = new Map(); const get = (x, y, z) => { const k = `${x},${y},${z}`; if (!at.has(k)) at.set(k, blockAt(new Vec3(x, y, z))); return at.get(k); };
  const digs = (x, y, z, b) => y < me.y && GROUND.test(b?.name ?? '');
  const seen = new Set([`${me.x},${y0},${me.z}`]); const todo = [[me.x, y0, me.z]]; const gaps = new Map(); const dig = []; const floor = new Set(); let hard = null;
  // the way down to it, under its own feet
  for (let y = me.y - 1; y >= y0; y--) { const b = get(me.x, y, me.z); if (!stands(b)) continue; if (!digs(me.x, y, me.z, b)) hard ??= b.name; dig.push(new Vec3(me.x, y, me.z)); }
  while (todo.length) {
    const [x, y, z] = todo.pop(); floor.add(`${x},${z}`);
    for (const [a, b, c] of SIDES) {
      const n = [x + a, y + b, z + c]; const k = n.join(); if (seen.has(k) || gaps.has(k)) continue; const block = get(...n);
      if (!inside(...n)) { if (!stands(block)) gaps.set(k, new Vec3(...n)); continue; }
      if (stands(block)) { if (!digs(...n, block) || FURNITURE.test(block.name)) continue; if (n[0] !== me.x || n[2] !== me.z) dig.push(new Vec3(...n)); }
      seen.add(k); todo.push(n);
    }
  }
  return { hard, gaps: [...gaps.values()], dig, floor: floor.size, cells: seen.size, box: { x0, y0, z0, width, length, height } };
}

/** Where round it such a room takes the least: the walls that stand are used. */
export function roomPlan(blockAt, me, size) {
  let best = null; const cost = (m) => m.gaps.length + m.dig.length - 3 * m.floor;
  for (let ox = 0; ox < size.width; ox++) for (let oz = 0; oz < size.length; oz++) { const m = measure(blockAt, me, me.x - ox, me.z - oz, size); if (!best || cost(m) < cost(best)) best = m; }
  return best;
}

/** What it may wall with: the blocks it named, or whatever plain ones it carries. */
export function stock(carried, named) {
  const list = named ? named.split(',').map((s) => s.trim().replace(/^minecraft:/, '')).filter(Boolean) : [...PLUG, ...Object.keys(carried).filter((n) => PLANKS.test(n))];
  const usable = list.filter((n) => (carried[n] ?? 0) > 0); return { usable, count: usable.reduce((s, n) => s + carried[n], 0) };
}

const doorOf = (carried) => Object.keys(carried).find((n) => /_door$/.test(n) && !/iron/.test(n)) ?? null;

/** Where in the wall on that side a door can go: a gap two high with firm ground under it, nearest to where it stands. */
export function doorway(plan, me, side, blockAt) {
  const v = LOOKS[side]; if (!v) return null; const { x0, y0, z0, width, length } = plan.box; const open = new Set(plan.gaps.map((g) => `${g}`));
  const line = v[0] ? Array.from({ length }, (_, i) => new Vec3(v[0] > 0 ? x0 + width : x0 - 1, y0, z0 + i)) : Array.from({ length: width }, (_, i) => new Vec3(x0 + i, y0, v[1] > 0 ? z0 + length : z0 - 1));
  return line.filter((p) => open.has(`${p}`) && open.has(`${p.offset(0, 1, 0)}`) && stands(blockAt(p.offset(0, -1, 0)))).sort((a, b) => a.distanceTo(me) - b.distanceTo(me))[0] ?? null;
}

export function lacks(bot, a) {
  const me = spot(bot); const carried = inv(bot); const at = (p) => bot.blockAt(p, false); const plan = roomPlan(at, me, sizeOf(a)); const out = [];
  if (plan.hard) out.push(`ground under its feet that can be dug (there is ${plan.hard})`);
  if (a.door) {
    if (!LOOKS[a.door]) out.push('door to be the side it is on: north, south, east or west');
    else if (!doorOf(carried)) out.push('a door it carries, to set one in');
    else if (sizeOf(a).down) out.push('a room at the height of the ground for a door (down 0)');
    else if (!doorway(plan, me, a.door, at)) out.push(`an open side to the ${a.door}, two high and with firm ground under it, for the door`);
  }
  const have = stock(carried, a.block).count + (a.block ? 0 : plan.dig.length); const need = plan.gaps.length - (a.door ? 2 : 0);
  if (have < need) out.push(`${need - have} more ${a.block ?? 'cobblestone, dirt, planks or the like'}: a room of that size here has ${need} gaps to fill, and it carries ${stock(carried, a.block).count}`);
  return out;
}

/** Makes the room round it. @returns {Promise<{closed:boolean, floor:number, placed:number, why:string|null}>} */
export async function closeRoom(bot, a) {
  bot.modes?.pause?.('unstuck');
  const size = sizeOf(a); const at = (p) => bot.blockAt(p, false); const start = spot(bot); const first = roomPlan(at, start, size); const { box } = first; let placed = 0; let why = null;
  const eye = () => bot.entity.position.offset(0, 1.62, 0); const mid = (p) => p.offset(0.5, 0.5, 0.5);
  const reach = async (p) => { // walks inside the room only
    if (eye().distanceTo(mid(p)) <= REACH - 0.4) return true;
    const cells = []; const y = spot(bot).y; for (let x = box.x0; x < box.x0 + box.width; x++) for (let z = box.z0; z < box.z0 + box.length; z++) { const c = new Vec3(x, y, z); if (!stands(at(c)) && !stands(at(c.offset(0, 1, 0))) && stands(at(c.offset(0, -1, 0)))) cells.push(c); }
    cells.sort((q, r) => mid(q).distanceTo(mid(p)) - mid(r).distanceTo(mid(p))); const to = cells[0]; if (to) await skills.goToPosition(bot, to.x, to.y, to.z, 0.5);
    return eye().distanceTo(mid(p)) <= REACH + 0.6;
  };
  const put = async (p, name, props) => {
    if (!(await reach(p))) return false; const b = at(p);
    if (b && !isEmpty(b) && !stands(b)) await clear(bot, p); // a torch or a flower where the wall goes
    try { await placeOriented(bot, { x: p.x, y: p.y, z: p.z, block: name, props }, 1); placed++; return true; } catch (e) { why = e.message; return false; }
  };
  // down: layer by layer, what is under its own feet last
  for (let y = start.y - 1; y >= box.y0 && !bot.interrupt_code; y--) {
    const me = spot(bot); const layer = first.dig.filter((p) => p.y === y).sort((p, q) => q.distanceTo(me) - p.distanceTo(me));
    for (const p of layer) { if (bot.interrupt_code) break; if (SIDES.some(([x, yy, z]) => /water|lava/.test(at(p.offset(x, yy, z))?.name ?? ''))) return { closed: false, floor: first.floor, placed, why: 'there is water or lava in the ground here' }; if (stands(at(p)) && (await reach(p))) await clear(bot, p); }
    for (let t = 0; t < 30 && spot(bot).y > y && !bot.interrupt_code; t++) await new Promise((r) => setTimeout(r, 50));
  }
  const left = () => { const me = spot(bot); return measure(at, new Vec3(me.x, Math.max(box.y0, me.y), me.z), box.x0, box.z0, { ...size, down: Math.max(0, me.y - box.y0) }); };
  if (a.door && !bot.interrupt_code) { const p = doorway(left(), spot(bot), a.door, at); if (p) await put(p, doorOf(inv(bot)), { facing: a.door }); }
  for (let pass = 0, stuck = 0; pass < 400 && stuck < 3 && !bot.interrupt_code; pass++) {
    const gaps = left().gaps; if (!gaps.length) break;
    const { usable } = stock(inv(bot), a.block); if (!usable.length) { why = `it has no more ${a.block ?? 'blocks'} to fill gaps with`; break; }
    const held = (p) => SIDES.some(([x, y, z]) => { const b = at(p.offset(x, y, z)); return stands(b) && !FURNITURE.test(b.name) && !/_door$/.test(b.name); }); const me = spot(bot);
    const near = gaps.filter(held).sort((p, q) => p.y - q.y || p.distanceTo(me) - q.distanceTo(me)); let did = false;
    for (const p of near.slice(0, 6)) { if (bot.interrupt_code) break; if (await put(p, usable[0])) { did = true; break; } }
    if (!did && !bot.interrupt_code) { // a roof over open walls hangs on nothing: one block on top of the wall holds the first of it
      const top = box.y0 + size.height; const hold = gaps.filter((p) => p.y === top).flatMap((p) => SIDES.slice(0, 4).map(([x, , z]) => p.offset(x, 0, z))).find((p) => !stands(at(p)) && stands(at(p.offset(0, -1, 0))));
      if (hold) did = await put(hold, usable[0]);
    }
    if (did) stuck = 0; else { stuck++; await new Promise((r) => setTimeout(r, 500)); } // a creature stands in the gap
  }
  const end = left(); return { closed: !end.gaps.length, floor: end.floor, cells: end.cells, placed, why: end.gaps.length ? why ?? `${end.gaps.length} gaps are left` : null };
}
