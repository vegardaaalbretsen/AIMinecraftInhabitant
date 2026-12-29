// What it has put into the world only to get somewhere: a pillar up to a branch, a row across a stream, a plug for one
// night. The path finder sets such blocks by itself and nobody was told of them, so towers of earth and cobble stood
// all over the land and not one of those who had left them knew. Somebody who climbs down from a pillar sees it.
//
// It is told, right after the work and later on; whether it stays is for the mind. `take_down` is the hand for it.
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import Vec3 from 'vec3';
import pf from 'mineflayer-pathfinder';
import * as skills from '../src/agent/library/skills.js';
import { SCAFFOLD, clear } from './build/builder.js';
import { takeUp } from './build/site.js';
import { underRock } from './prospect.js';

const LOOSE = new RegExp(`^(${[...SCAFFOLD, 'stone', 'gravel', 'sand', 'coarse_dirt', 'grass_block'].join('|')})$`);
// Somebody has made this, whoever it was: no path leads through it. Its own walls of plain stone it knows by their place.
const MADE = /_planks$|brick|glass|_door$|_stairs$|_slab$|_fence(_gate)?$|_wall$|_wool$|polished|^stripped|^smooth_|lantern|ladder|_sign$|trapdoor|concrete/;
const LOOSE_THINGS = /_bed$|chest$|barrel$|furnace$|smoker$|crafting_table$|torch$|_sign$|_carpet$/; // moved about in a home: gone from its place is no damage
const MEANT = /^(place|clear_site|make_way)$/; // set there to be there
const TRUNK = /^(?!stripped).*_log$/; // what is left standing of a tree when its crown is gone
const EMPTY = (b) => !b || b.boundingBox !== 'block';
/** A flower or a carpet stands there though one walks through it: one wall was a block short for an hour, of a flower that had been there all along. */
const GONE = (b, block) => EMPTY(b) && b?.name !== block;
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const TALL = 3;       // blocks: a pillar somebody else left is noticed from this height
const TOLD = 6;
const key = (p) => `${p.x},${p.y},${p.z}`;

/** Blocks that touch, also by an edge or a corner, are one thing. */
export function groups(cells) {
  const left = new Map(cells.map((c) => [key(c), c])); const out = [];
  while (left.size) {
    const [k, c] = left.entries().next().value; left.delete(k); const g = [c];
    for (let i = 0; i < g.length; i++) for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) { const n = `${g[i].x + dx},${g[i].y + dy},${g[i].z + dz}`; const o = left.get(n); if (o) { left.delete(n); g.push(o); } }
    out.push(g);
  }
  return out;
}

/** What a group looks like from outside. */
export function shapeOf(g) {
  const span = (k) => Math.max(...g.map((c) => c[k])) - Math.min(...g.map((c) => c[k])) + 1; const [w, h, l] = ['x', 'y', 'z'].map(span);
  const shape = g.length === 1 ? 'a single block' : w === 1 && l === 1 ? `a pillar ${h} high` : h === 1 && Math.min(w, l) === 1 ? `a row ${Math.max(w, l)} long` : `a heap ${w} by ${l} and ${h} high`;
  const low = g.reduce((a, b) => (b.y < a.y ? b : a)); const n = {}; for (const c of g) n[c.block] = (n[c.block] ?? 0) + 1;
  return { shape, blocks: g.length, of: Object.entries(n).sort((a, b) => b[1] - a[1])[0][0], x: low.x, y: low.y, z: low.z };
}

/** Bare pillars in sight that stand on their own: loose stuff, one block wide, nothing on top. @param {{name:string,x:number,y:number,z:number}[]} seen */
export function barePillars(blockAt, seen) {
  const free = (x, y, z) => SIDES.every(([dx, dz]) => EMPTY(blockAt(new Vec3(x + dx, y, z + dz)))); const out = [];
  for (const b of seen) {
    const loose = (n) => LOOSE.test(n) || (TRUNK.test(b.name) && n === b.name);
    if (!loose(b.name) || !EMPTY(blockAt(new Vec3(b.x, b.y + 1, b.z)))) continue;
    const cells = []; for (let y = b.y; free(b.x, y, b.z); y--) { const c = blockAt(new Vec3(b.x, y, b.z)); if (!c || !loose(c.name)) break; cells.push({ x: b.x, y, z: b.z, block: c.name }); }
    if (cells.length >= TALL) out.push(cells);
  }
  return out;
}

/**
 * No path of any skill goes through a building: a long way home ran out of time to search, and then the wall was as
 * good as a hillside, with the door two steps on. `mayBreakBuilt` on the movements lifts it, for who is shut in.
 */
let guarded = false;
export function guardBuildings() {
  if (guarded) return; guarded = true; const may = pf.Movements.prototype.safeToBreak;
  pf.Movements.prototype.safeToBreak = function (block, ...rest) { return (this.mayBreakBuilt || !this.bot?.inhabitant?.leftovers?.isBuilt?.(block)) && may.call(this, block, ...rest); };
}

export function installLeftovers(bot, { file = null, builtFile = null } = {}) {
  guardBuildings(); const built = new Map(); let builtChanged = false; // where -> what it has put there as part of a building
  try { for (const [k, n] of builtFile ? JSON.parse(readFileSync(builtFile, 'utf8')) : []) built.set(k, n); } catch { /* none yet */ }
  const left = new Map(); let changed = false;
  try { for (const c of file ? JSON.parse(readFileSync(file, 'utf8')) : []) left.set(key(c), c); } catch { /* none yet */ }
  const drop = (p) => { if (left.delete(key(p))) changed = true; };
  bot.on('blockPlaced', (_old, b) => {
    if (!b?.position || !LOOSE.test(b.name) || MEANT.test(bot.inhabitant?.doing ?? '')) return;
    const { x, y, z } = b.position; left.set(key(b.position), { x, y, z, block: b.name, at: Date.now() }); changed = true;
  });
  bot.on('blockDug', (b) => { drop(b.position); if (/^(build|clear_site|take_down)$/.test(bot.inhabitant?.doing ?? '') && built.delete(key(b.position))) builtChanged = true; }); // taken off on purpose; anything else is a hole in it
  /** What stands still. A place that is out of sight is taken to be as it was left. */
  const standing = () => {
    for (const c of left.values()) { const b = bot.blockAt(new Vec3(c.x, c.y, c.z), false); if (b && EMPTY(b)) drop(c); }
    // a plug in its own mine bothers nobody: one of its sides has to lie open to the sky
    return [...left.values()].filter((c) => !bot.blockAt(new Vec3(c.x, c.y, c.z), false) || SIDES.some(([dx, dz]) => { const p = new Vec3(c.x + dx, c.y, c.z + dz); return EMPTY(bot.blockAt(p, false)) && !underRock(bot, p); }));
  };
  const saveBuilt = () => { if (!builtFile || !builtChanged) return; builtChanged = false; try { writeFileSync(`${builtFile}.tmp`, JSON.stringify([...built])); renameSync(`${builtFile}.tmp`, builtFile); } catch (e) { console.error('[built] could not save:', e.message); } };
  const save = () => { saveBuilt(); if (!file || !changed) return; changed = false; try { writeFileSync(`${file}.tmp`, JSON.stringify([...left.values()])); renameSync(`${file}.tmp`, file); } catch (e) { console.error('[leftovers] could not save:', e.message); } };
  /** Gone from what it has built, whoever did it: as far as the place is in sight of it now. */
  const gone = () => {
    const out = []; const me = bot.entity?.position; if (!me) return out;
    for (const [k, block] of built) { const [x, y, z] = k.split(',').map(Number); if (Math.hypot(x - me.x, z - me.z) > 48) continue; const b = bot.blockAt(new Vec3(x, y, z), false); if (b && GONE(b, block)) out.push({ x, y, z, block, distance: Math.round(Math.hypot(x - me.x, y - me.y, z - me.z)) }); }
    return out.sort((a, b) => a.distance - b.distance);
  };
  /** Takes back that something is meant to stand there, where nothing stands any more. @param {(c:{x:number,y:number,z:number})=>boolean} where */
  const forget = (where) => { let n = 0; for (const k of [...built.keys()]) { const [x, y, z] = k.split(',').map(Number); if (!where({ x, y, z })) continue; const b = bot.blockAt(new Vec3(x, y, z), false); if (b && GONE(b, built.get(k))) { built.delete(k); n++; } } if (n) builtChanged = true; return n; };
  /** Whether it stands in a building of its own: walls of it on every side and something of it overhead. */
  const indoors = () => {
    const p = bot.entity?.position?.floored(); if (!p) return false; const has = (x, y, z) => built.has(`${x},${y},${z}`);
    const any = (n, f) => Array.from({ length: n }, (_, i) => i + 1).some(f);
    return any(8, (h) => has(p.x, p.y + 1 + h, p.z)) && SIDES.every(([dx, dz]) => any(14, (i) => [0, 1, 2].some((h) => [-1, 0, 1].some((s) => has(p.x + dx * i + dz * s, p.y + h, p.z + dz * i + dx * s)))));
  };
  const timer = setInterval(save, 10_000); timer.unref?.(); bot.once('end', () => { clearInterval(timer); save(); });
  bot.inhabitant = { ...(bot.inhabitant ?? {}), leftovers: { standing, drop, /* changed by hand on purpose: that is how it is meant to be now */ byHand: (p, now) => { const k = key(p); if (!built.has(k)) return; if (/air$/.test(now)) built.delete(k); else built.set(k, now); builtChanged = true; }, gone, forget, indoors, keep: (p) => { drop(p); if (p.block && !LOOSE_THINGS.test(p.block) && built.get(key(p)) !== p.block) { built.set(key(p), p.block); builtChanged = true; } }, isOwn: (b) => !!b?.position && built.has(key(b.position)), isBuilt: (b) => !!b?.position && (built.has(key(b.position)) || MADE.test(b.name ?? '')), since: (t) => groups(standing().filter((c) => c.at >= t)).map(shapeOf) } };
}

/** Its own, wherever they are, and bare pillars in sight that it does not remember putting up; the nearest first. */
export function leftoversTold(bot, near = []) {
  const own = bot.inhabitant?.leftovers?.standing?.() ?? []; const mine = new Set(own.map(key)); const me = bot.entity.position; const far = (g) => Math.round(Math.hypot(g.x - me.x, g.z - me.z));
  const all = [...groups(own).map((g) => ({ ...shapeOf(g), own: true })), ...barePillars((p) => bot.blockAt(p, false), near).filter((g) => !g.some((c) => mine.has(key(c)) || bot.inhabitant?.leftovers?.isOwn?.({ position: c }))).map((g) => ({ ...shapeOf(g), own: false }))].map((g) => ({ ...g, distance: far(g) })).sort((a, b) => a.distance - b.distance);
  const about = all.filter((g) => g.distance <= 32);
  return { list: all.slice(0, TOLD), total: all.length, blocks: all.reduce((s, g) => s + g.blocks, 0), near: about.length, near_blocks: about.reduce((s, g) => s + g.blocks, 0) };
}

/** The group that stands at this place, its own or a bare pillar. */
function groupAt(bot, a) {
  const by = (g) => Math.min(...g.map((c) => Math.abs(c.x - a.x) + Math.abs(c.z - a.z) + Math.max(0, Math.abs(c.y - a.y) - 1)));
  const own = groups(bot.inhabitant?.leftovers?.standing?.() ?? []).filter((g) => by(g) <= 2).sort((p, q) => by(p) - by(q))[0]; if (own) return own;
  const seen = []; for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (let y = a.y - 4; y <= a.y + 24; y++) { const b = bot.blockAt(new Vec3(a.x + dx, y, a.z + dz)); if (b) seen.push({ name: b.name, x: a.x + dx, y, z: a.z + dz }); }
  return barePillars((p) => bot.blockAt(p, false), seen).sort((p, q) => by(p) - by(q))[0] ?? null;
}

/** From the top down, as anybody does it: from beside it as far as the arm reaches, else up onto it and down with it. */
async function takeDown(bot, a) {
  const begun = Date.now(); const cells = a._cells; const tried = new Map(); let gone = 0;
  const there = (c) => !EMPTY(bot.blockAt(new Vec3(c.x, c.y, c.z), false));
  while (!bot.interrupt_code && Date.now() - begun < 240_000) {
    const helped = (bot.inhabitant?.leftovers?.standing?.() ?? []).filter((c) => c.at >= begun); // what it set to get up there goes too
    const rest = [...cells, ...helped.filter((h) => !cells.some((c) => key(c) === key(h)))].filter((c) => there(c) && (tried.get(key(c)) ?? 0) < 3); if (!rest.length) break;
    const top = Math.max(...rest.map((c) => c.y)); const c = rest.filter((r) => r.y === top).sort((p, q) => bot.entity.position.distanceTo(new Vec3(p.x, p.y, p.z)) - bot.entity.position.distanceTo(new Vec3(q.x, q.y, q.z)))[0]; const v = new Vec3(c.x, c.y, c.z);
    tried.set(key(c), (tried.get(key(c)) ?? 0) + 1);
    const eye = bot.entity.position.offset(0, 1.62, 0); if (eye.distanceTo(v.offset(0.5, 0.5, 0.5)) > 4.2 && c.y > Math.floor(bot.entity.position.y) + 1) await skills.goToPosition(bot, c.x, c.y + 1, c.z, 0);
    if (await clear(bot, v)) { gone++; bot.inhabitant?.leftovers?.drop(v); }
  }
  const xs = cells.map((c) => c.x); const zs = cells.map((c) => c.z);
  if (!bot.interrupt_code) await takeUp(bot, { x0: Math.min(...xs) - 1, x1: Math.max(...xs) + 1, z0: Math.min(...zs) - 1, z1: Math.max(...zs) + 1, y: Math.min(...cells.map((c) => c.y)) });
  a._left = cells.filter(there).length; const told = `${gone} blocks taken down${a._left ? `, ${a._left} still stand` : ', and nothing of it is left'}`;
  if (a._left) skills.log(bot, told); return { told, taken: gone };
}

/** Puts back what is gone from its own building, with what it carries. */
async function mend(bot, a) {
  const begun = Date.now(); let put = 0; const lacks = {};
  for (const g of a._gone.sort((p, q) => p.y - q.y)) {
    if (bot.interrupt_code || Date.now() - begun > 240_000) break;
    const has = (n) => bot.inventory.items().some((i) => i.name === n); const block = has(g.block) ? g.block : a.with && has(a.with) ? a.with : null;
    if (!block) { lacks[g.block] = (lacks[g.block] ?? 0) + 1; continue; }
    await skills.placeBlock(bot, block, g.x, g.y, g.z, 'side', true); if (!GONE(bot.blockAt(new Vec3(g.x, g.y, g.z), false), block)) { put++; bot.inhabitant.leftovers.keep({ ...g, block }); }
  }
  const l = Object.entries(lacks).map(([k, n]) => `${n} ${k}`).join(', '); const told = `${put} of ${a._gone.length} blocks put back${l ? `; it carries no more of: ${l}` : ''}`;
  if (put < a._gone.length) skills.log(bot, told); return { told, put };
}

export const LEFTOVER_SKILLS = {
  mend: {
    description: 'Put back the blocks that are gone from what it has built itself, all that it knows of within 24 blocks, with the same blocks from its pockets. with names another block it carries, for where the right one is lacking: a wall with the wrong stone in it keeps out more than a hole.',
    args: { with: 'string?' }, timeout_s: 300, retry_when: ['inventory', 'body'],
    needs: (bot, a) => { a._gone = (bot.inhabitant?.leftovers?.gone?.() ?? []).filter((g) => g.distance <= 24); if (!a._gone.length) return ['something that is gone from what it has built, within 24 blocks']; const kinds = [...new Set(a._gone.map((g) => g.block))]; return [...kinds, a.with].some((k) => k && bot.inventory.items().some((i) => i.name === k)) ? [] : [`any of ${kinds.join(', ')} in its inventory, or another block it does carry, named in with`]; },
    run: mend,
    done: (bot, a) => !!a._gone && a._gone.every((g) => !GONE(bot.blockAt(new Vec3(g.x, g.y, g.z), false), g.block)),
  },
  take_down: {
    description: 'Take down a pillar, a row or a heap of loose blocks that stands at x y z, all of it at once, and pick up the blocks: what was put up only to climb, cross or close something. High ones are taken from the top.',
    args: { x: 'number', y: 'number', z: 'number' },
    timeout_s: 300, retry_when: ['inventory', 'body'],
    needs: (bot, a) => { a._cells = groupAt(bot, { x: Math.floor(a.x), y: Math.floor(a.y), z: Math.floor(a.z) }); return a._cells ? [] : ['a pillar, row or heap of loose blocks at that place (its places are in what it perceives)']; },
    run: takeDown,
    done: (bot, a) => !!a._cells && a._cells.every((c) => { const b = bot.blockAt(new Vec3(c.x, c.y, c.z), false); return b && EMPTY(b); }),
  },
};
