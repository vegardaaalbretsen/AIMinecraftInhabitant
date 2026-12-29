// Carrying out a design (prompt 02b, steps 3 to 5 and 7): prepare the site, lay the foundation, place every block
// in an order that works, with scaffolding where it cannot reach, then compare every block with the design and
// repair the differences. Each placed block is reported with the part of the design it belongs to.
//
// Nothing is kept between runs but the design and where it stands: building again compiles the same blocks,
// skips what is already right and does the rest. So stopping, a crash or missing materials only pause it.
import { whyNotHeld } from './holds.js';
import pf from 'mineflayer-pathfinder';
import Vec3 from 'vec3';
import * as skills from '../../src/agent/library/skills.js';
import { compile, DIRS } from './compile.js';
import { DESIGN_FORMAT } from './design.js';
import { picture } from './picture.js';
import { blockInfo } from './info.js';
import { SOWN, placeOriented, hasHold, matches, isEmpty, itemFor, REACH, comesWith } from './place.js';
import { FURNITURE } from '../room.js';
import { othersWalls, theirsInWay } from './neighbours.js';
import { openGround, standingOn } from './ground.js';
import { plotOf, siteWork } from './site.js';

export const SCAFFOLD = ['dirt', 'cobblestone', 'cobbled_deepslate', 'netherrack', 'andesite', 'diorite', 'granite', 'tuff'];
const REPAIR_ROUNDS = 3;
/** Nothing to clear in a room: it is empty, or somebody's bed, chest or furnace stands there. Clearing those out would break the home the walls are for. */
const roomy = (b) => isEmpty(b) || FURNITURE.test(b.name);
const key = (p) => `${p.x},${p.y},${p.z}`;
const inv = (bot) => { const c = {}; for (const it of bot.inventory.items()) c[it.name] = (c[it.name] ?? 0) + it.count; return c; };

let infoCache = null;
const info = (bot) => (infoCache ??= blockInfo(bot.version));

const ROUND_IT = 'the cleared ground round the building'; // compile.js
/** The drawing in the world, with what was changed by hand since left as it was made (hand.js). */
export function planFor(bot, a, begin = false) {
  const plan = drawnPlan(bot, a); const hand = bot.inhabitant?.hand; if (!hand || a.as_drawn === 'yes' || !plan.blocks.length) return plan;
  const { kept, by_hand } = hand.over(plan.blocks, { begin }); if (!by_hand.length) return plan;
  for (const b of by_hand) if (plan.materials?.[b.drawn]) plan.materials[b.drawn]--;
  const own = new Set(by_hand.filter((b) => b.now !== 'air').map(key)); plan.air = plan.air.filter((s) => !own.has(key(s)));
  return Object.assign(plan, { blocks: kept, by_hand });
}

function drawnPlan(bot, a) {
  const plan = compile(a.design, { x: a.x, y: a.y, z: a.z, facing: a.facing }, info(bot));
  // The room it would like round it ends where the neighbour's house begins, and so does a path: two whose walls stood
  // apart took the porch and the eaves off each other all morning, for nothing but free air.
  if (a.design?.kind !== 'building' || !bot.inhabitant?.leftovers?.isOwn || !plan.blocks.length) return plan;
  const plot = plotOf(plan, a.y); for (const c of plan.columns) { plot.x0 = Math.min(plot.x0, c.x); plot.x1 = Math.max(plot.x1, c.x); plot.z0 = Math.min(plot.z0, c.z); plot.z1 = Math.max(plot.z1, c.z); }
  const o = othersWalls(bot, plot); if (!o) return plan;
  plan.air = plan.air.filter((s) => !(s.part === ROUND_IT && o.cells.has(`${s.x},${s.y},${s.z}`)));
  const end = plan.columns.findIndex((c) => [0, 1, 2, 3].some((h) => o.cells.has(`${c.x},${c.near_y + h},${c.z}`))); if (end >= 0) plan.columns = plan.columns.slice(0, end); // from the door outwards
  return plan;
}

/** A tree is no ground: nothing stands on leaves, and a foundation goes down past them, to where the ground is. */
const TREE = /leaves|_log$|_wood$|_stem$|mushroom_block|^vine$|^snow$/;
export const noGround = (b) => isEmpty(b) || TREE.test(b.name);

/** How high the floor of a building lies over the ground its site has, trees and its own foundation left out; below it is negative. Null when it cannot tell. */
function liftOf(bot, plan, a) {
  if (a.design?.kind !== 'building' || !plan.blocks.length) return null;
  const own = plan.foundation[0]?.block; const skip = /^cobble/.test(own ?? '') ? own : null; const tops = [];
  for (const k of new Set(plan.blocks.filter((b) => b.group === 'floor' || b.group === 'walls').map((b) => `${b.x},${b.z}`))) {
    const [x, z] = k.split(',').map(Number);
    for (let y = a.y + 12; y >= a.y - 24; y--) { const b = bot.blockAt(new Vec3(x, y, z)); if (b && !noGround(b) && b.name !== skip && !FURNITURE.test(b.name) && !/water|lava/.test(b.name)) { tops.push(y); break; } }
  }
  if (!tops.length) return null; tops.sort((p, q) => p - q); const level = tops[Math.floor(tops.length / 2)];
  return { by: a.y - level, level };
}

/** The ground at a column: the top block that is not empty, near the height given. */
function groundAt(bot, x, z, nearY, skip = null, own = null) {
  for (let y = nearY + 6; y >= nearY - 8; y--) {
    if (own?.includes(y)) continue; // a block of the building itself
    const b = bot.blockAt(new Vec3(x, y, z));
    if (b && !isEmpty(b) && !/leaves|_log$/.test(b.name) && b.name !== skip) return y;
  }
  return null;
}

/** Every block the design will need here, counted on the site: the foundation and the ground-following work too. */
export function materialsNeeded(bot, plan, contents = true) {
  const need = {};
  const add = (b, n = 1) => { const it = itemFor(b); need[it] = (need[it] ?? 0) + n; };
  for (const b of plan.blocks) if (!b.auto && (contents || b.group !== 'contents') && !matches(bot.blockAt(new Vec3(b.x, b.y, b.z)), b)) add(b.block);
  for (const f of plan.foundation) {
    let n = 0;
    for (let y = f.top; y > f.top - 8; y--) { const b = bot.blockAt(new Vec3(f.x, y, f.z)); if (!b || !noGround(b)) break; n++; }
    if (n) add(f.block, n);
  }
  const cp = columnPlan(bot, plan.columns);
  for (const c of plan.columns) {
    if (c.mode === 'replace_top') { if (c.block !== 'farmland') add(c.block); continue; } // earth is tilled where it lies
    const p = cp.get(c);
    for (const b of p ? p.stack : [c.block]) add(b);
  }
  return need;
}

export function missingMaterials(bot, plan) {
  const have = inv(bot);
  return Object.entries(materialsNeeded(bot, plan)).filter(([k, v]) => (have[k] ?? 0) < v).map(([k, v]) => `${v - (have[k] ?? 0)} more ${k}${/_bed$/.test(k) ? ' (a bed of any other colour set in its place does as well; a dye colours it later)' : ''}`);
}

/** What the rest does not rest on: a gap for a door can stay open while the roof goes on. */
const CAN_WAIT = new Set(['openings', 'details', 'decoration', 'contents']);

/** The item it needs for the next block of the work, in the order `build` goes: foundation, then the design. Null when nothing is left to place. */
export function nextItem(bot, plan) {
  for (const f of plan.foundation) if (noGround(bot.blockAt(new Vec3(f.x, f.top, f.z)))) return itemFor(f.block);
  const left = plan.blocks.filter((x) => !x.auto && !matches(bot.blockAt(new Vec3(x.x, x.y, x.z)), x));
  const b = left.find((x) => !CAN_WAIT.has(x.group) || (inv(bot)[itemFor(x.block)] ?? 0) > 0) ?? left[0];
  if (b) return itemFor(b.block);
  const cp = columnPlan(bot, plan.columns);
  const c = plan.columns.find((x) => !columnDone(bot, x, cp));
  return c ? itemFor(c.block) : null;
}

/** Whether the whole design stands in the world, with nothing in its rooms and no scaffolding left. */
export function isBuilt(bot, a, plan = planFor(bot, a)) {
  return !plan.questions.length && plan.blocks.every((b) => matches(bot.blockAt(new Vec3(b.x, b.y, b.z)), b))
    && plan.air.every((s) => roomy(bot.blockAt(new Vec3(s.x, s.y, s.z)))) && scaffoldLeft(bot, a, plan) === 0
    && (() => { const cp = columnPlan(bot, plan.columns); return plan.columns.filter((c) => !c.after).every((c) => columnDone(bot, c, cp)); })();
}

/**
 * A design held against its site, before or during the work: what it takes, what stands, what is in the way. The
 * same things a builder finds by pacing out the site and counting; it changes nothing.
 */
export function survey(bot, a, compared = false) {
  if (!DIRS[a.facing]) return { questions: ['Which way does the front face (facing: north, south, east or west)?'] };
  if (![a.x, a.y, a.z].every(Number.isInteger)) return { questions: ['Where is its front-left corner (x, y, z, whole numbers)?'] };
  const plan = planFor(bot, a);
  if (plan.questions.length) return { questions: plan.questions, format: DESIGN_FORMAT };
  if (a.look) return picture(a.design, info(bot)); // on paper only: the place need not be in sight
  const spots = [...plan.blocks, ...plan.columns.map((c) => ({ x: c.x, y: c.near_y, z: c.z }))];
  if (spots.some((s) => !bot.blockAt(new Vec3(s.x, s.y, s.z)))) return { questions: [], loaded: false };
  const at = (s) => bot.blockAt(new Vec3(s.x, s.y, s.z));
  const gone = []; // what is taken away for it, block by block
  const parts = {}; let right = 0; let total = 0; let clear = 0;
  for (const b of plan.blocks) {
    if (b.auto) { if (/_door$/.test(b.block) && !matches(at(b), b) && !isEmpty(at(b)) && at(b).name !== b.block) { clear++; gone.push([b.x, b.y, b.z]); } continue; }
    const p = (parts[b.group ?? 'other'] ??= { done: 0, of: 0 }); const ok = matches(at(b), b);
    p.of++; total++; if (ok) { p.done++; right++; } else if (!isEmpty(at(b))) { clear++; gone.push([b.x, b.y, b.z]); }
  }
  const cp = columnPlan(bot, plan.columns);
  for (const c of plan.columns) { const p = (parts[c.part ?? 'other'] ??= { done: 0, of: 0 }); p.of++; total++; if (columnDone(bot, c, cp)) { p.done++; right++; } }
  for (const s of plan.air) if (!roomy(at(s))) { clear++; gone.push([s.x, s.y, s.z]); }
  // its own things on the site: those in the rooms stay, those where a wall or the floor comes would be broken
  const named = (s) => ({ block: at(s).name, x: s.x, y: s.y, z: s.z }); const thing = (s) => FURNITURE.test(at(s)?.name ?? '');
  const inside = plan.air.filter((s) => s.part?.startsWith('inside') || s.part === 'the room underground').filter(thing).map(named);
  const breaks = plan.blocks.filter((b) => thing(b) && !matches(at(b), b)).map(named);
  const flat = [...new Set(plan.blocks.map((b) => `${b.x},${b.z}`))].map((k) => k.split(',').map(Number));
  const ground = flat.map(([x, z]) => groundAt(bot, x, z, a.y)).filter((y) => y != null);
  const wet = flat.filter(([x, z]) => [a.y, a.y + 1].some((y) => /water|lava/.test(bot.blockAt(new Vec3(x, y, z))?.name ?? ''))).length;
  const bed = (e) => /_bed$/.test(e.block); // a bed is two blocks, but one thing
  const once = (l) => l.filter((e, i) => !bed(e) || l.findIndex(bed) === i);
  let fill = 0; // the ground under and round the floor, where it falls away
  for (const f of plan.foundation) for (let y = f.top; y > f.top - 8 && noGround(bot.blockAt(new Vec3(f.x, y, f.z))); y--) fill++;
  // high work needs something to stand on, which `build` asks for: better known before the walk to the site
  const design = new Set(plan.blocks.map((b) => b.block));
  const stand_on = right < total && plan.size.top - a.y > 3 ? SCAFFOLD.filter((s) => !design.has(s)).slice(0, 3) : null;
  // where it lies: the corner and the front alone were read the wrong way round, and a bed was left outside its room
  const body = plan.blocks.filter((b) => !['roof', 'details', 'decoration', 'contents'].includes(b.group)); const lies = body.length ? body : spots; const span = (k) => [Math.min(...lies.map((s) => s[k])), Math.max(...lies.map((s) => s[k]))];
  const rooms = plan.air.some((s) => s.part?.startsWith('inside') || s.part === 'the room underground');
  // once walls of it stand, they are what is highest there, and no ground
  let lift = null; const over = compared || right > total / 4 ? null : liftOf(bot, plan, a);
  if (over && (over.by >= 2 || over.by <= -3)) { const o = survey(bot, { ...a, y: over.level }, true); lift = { ...over, clear, at_level: o.loaded ? { fill: o.fill, clear: o.clear } : null, trees: flat.filter(([x, z]) => { for (let y = over.level + 1; y <= a.y + 6; y++) if (TREE.test(bot.blockAt(new Vec3(x, y, z))?.name ?? '')) return true; return false; }).length }; }
  const covers = { x: span('x'), y: [span('y')[0], Math.max(span('y')[1], plan.size?.top ?? -Infinity)], z: span('z') };
  const stands = compared || a.design.kind !== 'building' || right === total ? null : standingOn(bot, plan, covers, a.y);
  if (stands) { const o = othersWalls(bot, plotOf(plan, a.y)); if (o) { const { cells, ...rest } = o; stands.others = { ...rest, in_way: theirsInWay(bot, plan, o) }; } }
  const plot = compared || a.design.kind !== 'building' || right > total / 20 ? null : siteWork(bot, plotOf(plan, a.y));
  const yard = plot?.loaded ? { above: plot.above.length, holes: plot.holes.length } : null;
  // elsewhere is only looked for while there is something to choose
  const elsewhere = stands && (stands.things.length || stands.count > 3 || clear > total / 4) && right < total / 4 ? openGround(bot, a, covers) : null;
  return { questions: [], loaded: true, yard, lift, stands, elsewhere, covers: { x: span('x'), y: [span('y')[0], Math.max(span('y')[1], plan.size?.top ?? -Infinity)], z: span('z') }, rooms, total, right, inside: once(inside), breaks: once(breaks), fill, stand_on, parts, needs: materialsNeeded(bot, plan, false), gone, unfurnished: !!plan.unfurnished, space: plan.space ?? null, contents: plan.blocks.filter((b) => b.group === 'contents' && !b.auto).map((b) => ({ block: b.block, x: b.x, y: b.y, z: b.z, stands: matches(at(b), b) })), clear, rock: rockInWay(bot, plan), wet, no_ground: plan.blocks.length ? flat.length - ground.length : 0,
    ground: ground.length ? [Math.min(...ground), Math.max(...ground)] : null, floor_y: plan.blocks.length ? a.y : null, built: isBuilt(bot, a, plan) };
}

/** Whether a block is rock or the like that gives way only to a pickaxe, and it carries none that does. */
export const tooHard = (bot, b) => /pickaxe/.test(b?.material ?? '') && !!b.harvestTools && !bot.inventory.items().some((i) => b.harvestTools[i.type]);

/** What stands where the design comes that takes a pickaxe, block by block. */
export function rockInWay(bot, plan) {
  const out = {}; const at = (s) => bot.blockAt(new Vec3(s.x, s.y, s.z));
  const count = (b) => { if (/pickaxe/.test(b?.material ?? '') && b.harvestTools) out[b.name] = (out[b.name] ?? 0) + 1; };
  for (const b of plan.blocks) if (!b.auto && !matches(at(b), b) && !isEmpty(at(b))) count(at(b));
  for (const s of plan.air) if (!roomy(at(s))) count(at(s));
  return out;
}

/** The part of a door or a bed that comes by itself with the block that is put down. */
export const otherHalves = (blocks, b) => blocks.filter((o) => o.auto && o.block === b.block && comesWith(blocks, o) === b);

/** Pathfinder movements that never break a block of the design that is already right. */
function movementsFor(bot, protect, scaffold) {
  const m = new pf.Movements(bot);
  m.canDig = true;
  m.allow1by1towers = !!scaffold;
  m.scafoldingBlocks = scaffold ? [bot.registry.itemsByName[scaffold].id] : [];
  m.allowParkour = false;
  m.exclusionAreasBreak.push((b) => (protect.has(key(b.position)) || FURNITURE.test(b.name) || tooHard(bot, b) ? 1000 : 0));
  return m;
}

/** On a ladder a player who lets go slides down; holding sneak keeps it where it is, as players do. */
function holdOnLadder(bot) {
  const at = bot.blockAt(bot.entity.position.floored());
  const onLadder = at?.name === 'ladder' || bot.blockAt(bot.entity.position.offset(0, 0.5, 0).floored())?.name === 'ladder';
  bot.setControlState('sneak', !!onLadder);
}

/** Walk until the spot is within reach, without standing in it. */
/** Whether any part of its body is in a block's place; with `under` also when it stands on it. It is 0.6 wide: half in a hole it stood in its own way, with its middle over the next block. */
export function inTheWay(at, pos, under = false) {
  const wide = 0.5 + 0.3 - 0.001; if (Math.abs(at.x - (pos.x + 0.5)) >= wide || Math.abs(at.z - (pos.z + 0.5)) >= wide) return false;
  return at.y + 1.8 > pos.y && at.y < pos.y + 1 - 0.001 + (under ? 0.1 : 0);
}

export async function approach(bot, pos, protect, scaffold, under = false) {
  const eye = () => bot.entity.position.offset(0, bot.entity.eyeHeight ?? 1.62, 0);
  const inside = () => inTheWay(bot.entity.position, pos, under);
  if (eye().distanceTo(pos.offset(0.5, 0.5, 0.5)) <= REACH - 0.4 && !inside()) return true;
  bot.pathfinder.setMovements(movementsFor(bot, protect, scaffold));
  const goal = new pf.goals.GoalCompositeAll([new pf.goals.GoalNear(pos.x, pos.y, pos.z, 3), new pf.goals.GoalInvert(new pf.goals.GoalNear(pos.x, pos.y, pos.z, 1))]);
  bot.setControlState('sneak', false);
  const watch = setInterval(() => { if (bot.interrupt_code) bot.pathfinder.stop(); }, 200);
  try { await bot.pathfinder.goto(goal); } catch { /* checked below */ } finally { clearInterval(watch); }
  holdOnLadder(bot);
  return eye().distanceTo(pos.offset(0.5, 0.5, 0.5)) <= REACH && !inside();
}

/**
 * Breaks one block, the builder's own way: within reach by its own movement (which never breaks the design), with
 * the best tool it carries, and never more than 15 seconds on it. Mindcraft's breakBlockAt walked its own way and
 * could not get there from a ladder, and tried for ever.
 */
export async function clear(bot, pos, protect = new Set(), scaffold = null, stepOff = false) {
  const b = bot.blockAt(pos);
  if (!b || isEmpty(b) || b.name === 'bedrock' || b.hardness == null || b.hardness < 0) return isEmpty(b);
  // by hand it takes many times as long and gives nothing: that is for the mind to know of, not for the body to begin
  if (tooHard(bot, b)) throw new Error(`It has not the right tool for ${b.name} at ${pos.x} ${pos.y} ${pos.z}, which stands in the way: that takes a pickaxe, and it carries none. What is built stays.`);
  if (!(await approach(bot, pos, protect, scaffold, stepOff)) && !(stepOff && await approach(bot, pos, protect, scaffold))) return false;
  if (!bot.canDigBlock(bot.blockAt(pos))) return false; // out of reach after all
  try { await bot.tool?.equipForBlock?.(b, {}); } catch { /* bare hands */ }
  try {
    await Promise.race([bot.dig(bot.blockAt(pos), true), new Promise((_, rej) => setTimeout(() => rej(new Error('too slow')), 15_000))]);
  } catch { try { bot.stopDigging(); } catch { /* not digging */ } }
  return isEmpty(bot.blockAt(pos));
}

/** A building drawn anew on its old ground: what the old one had there and is gone is no hole in the new one. `mend` put back 28 blocks of a wall that `build` had just taken down for the new drawing, and so on, round after round. */
export function forgetOld(bot, plan, level) {
  const l = bot.inhabitant?.leftovers; if (!l?.forget || !plan.blocks.length) return 0; const p = plotOf(plan, level);
  const want = new Set([...plan.blocks, ...plan.foundation.map((f) => ({ ...f, y: f.top }))].map(key));
  return l.forget((c) => c.x >= p.x0 && c.x <= p.x1 && c.z >= p.z0 && c.z <= p.z1 && c.y >= level - 1 && !want.has(key(c)));
}

/**
 * Builds the design. Returns a summary. Throws only when the body cannot go on; a stop leaves it half done, which
 * the next run continues.
 * @param {any} bot @param {{design:object, x:number, y:number, z:number, facing:string, build_id?:string|number}} a
 */
export async function build(bot, a) {
  const plan = planFor(bot, a, true);
  if (plan.questions.length) throw new Error(`The design leaves open: ${plan.questions.join(' ')}`);
  const emit = bot.inhabitant?.emit ?? (() => {});
  forgetOld(bot, plan, a.y);
  const buildId = a.build_id ?? a._build_id ?? null;
  const want = new Map(plan.blocks.map((b) => [key(b), b]));
  const protect = new Set();          // blocks of the design that are already right: never broken on the way
  const scaffolds = new Set();        // blocks it placed only to stand on
  const designItems = new Set(plan.blocks.map((b) => itemFor(b.block)).concat(plan.foundation.map((f) => f.block)));
  const scaffold = SCAFFOLD.find((s) => !designItems.has(s) && (inv(bot)[s] ?? 0) > 0) ?? null;
  // scaffolding is only what the pathfinder puts down to stand on: the chosen scaffold block, placed while the
  // builder itself was not placing. The foundation and the design are never taken for scaffolding.
  let placing = false;
  const onPlaced = (_old, nu) => { if (nu && !placing && scaffold && nu.name === scaffold && !want.has(key(nu.position))) scaffolds.add(key(nu.position)); };
  bot.on('blockPlaced', onPlaced);
  const stats = { placed: 0, already: 0, cleared: 0, failed: [], repaired: 0, rounds: 0 };
  // placing block after block from one spot is not being stuck; the action manager wakes the reflex when it ends
  bot.modes?.pause?.('unstuck');
  const stop = () => !!bot.interrupt_code;
  // What it lacks it cannot place, and going on would hang a roof on walls that are not there: stop, and carry on
  // from here when it comes back with more. What stands already cannot be lost.
  const without = (block) => { const it = itemFor(block); if ((inv(bot)[it] ?? 0) > 0) return false; stats.out_of = it; stats.still_needs = materialsNeeded(bot, plan); skills.log(bot, `Ran out of ${it}. What is built stays; run it again with more.`); return true; };
  const reserved = bot.reserved_blocks ?? (bot.reserved_blocks = new Map());
  for (const it of designItems) reserved.set(it, Date.now() + 3600_000); // Mindcraft's own paths do not build with them

  // nobody can carry tilled earth or a growing plant: the one is made with a hoe, the other sown
  const hoe = () => bot.inventory.items().find((i) => i.name.endsWith('_hoe')) ?? null;
  const onto = async (p, it) => { if (bot.entity.position.distanceTo(p.offset(0.5, 1, 0.5)) > 3.6) await skills.goToPosition(bot, p.x, p.y + 1, p.z, 2); await bot.equip(it, 'hand'); await bot.activateBlock(bot.blockAt(p), new Vec3(0, 1, 0)); await new Promise((r) => setTimeout(r, 250)); };
  const till = async (p) => { const up = p.offset(0, 1, 0); if (!isEmpty(bot.blockAt(up)) || !/^(air|cave_air)$/.test(bot.blockAt(up)?.name ?? '')) await clear(bot, up, protect, scaffold); if (bot.blockAt(p)?.name !== 'farmland') { if (!/^(grass_block|dirt|dirt_path)$/.test(bot.blockAt(p)?.name ?? '')) return false; for (let i = 0; i < 3 && bot.blockAt(p)?.name !== 'farmland' && !stop(); i++) await onto(p, hoe()); } return bot.blockAt(p)?.name === 'farmland'; };
  // dry or trodden soil turns back to earth, and is tilled again
  const sow = async (p, seed, crop) => { const it = bot.inventory.items().find((i) => i.name === seed); if (!it || (bot.blockAt(p)?.name !== 'farmland' && !(hoe() && await till(p)))) return false; await onto(p, it); return bot.blockAt(p.offset(0, 1, 0))?.name === crop; };

  const placeOne = async (b, reason = b.part) => {
    const pos = new Vec3(b.x, b.y, b.z);
    if (matches(bot.blockAt(pos), b)) { protect.add(key(b)); stats.already++; return true; }
    if (!isEmpty(bot.blockAt(pos))) { if (!(await clear(bot, pos, protect, scaffold, true))) return false; stats.cleared++; } // not the ground under its own feet: it falls in, and stands where the block goes
    // a door is two high and a bed two long: a stone where the other half comes, and the game refuses the whole of it
    if (/_door$|_bed$/.test(b.block)) for (const o of otherHalves(plan.blocks, b)) { const q = new Vec3(o.x, o.y, o.z); if (!isEmpty(bot.blockAt(q)) && bot.blockAt(q).name !== b.block && await clear(bot, q, protect, scaffold)) stats.cleared++; }
    if (isEmpty(bot.blockAt(pos)) && !hasHold(bot, b)) { stats.failed.push({ ...pos, block: b.block, why: `Nothing to place the ${b.block} against at ${pos} the way the design wants it.` }); return false; } // seen from here: no walk for that
    if (!(await approach(bot, pos, protect, scaffold))) return false;
    placing = true;
    try {
      await placeOriented(bot, b);
      protect.add(key(b)); bot.inhabitant?.leftovers?.keep(b); // part of the design, not something to stand on
      stats.placed++;
      emit('block_placed', { x: b.x, y: b.y, z: b.z, block: b.block, part: reason, build_id: buildId, kind: a.design.kind, purpose: a.design.purpose ?? null });
      return true;
    } catch (e) { stats.failed.push({ ...pos, block: b.block, why: e.message.slice(0, 160) }); return false; } finally { placing = false; }
  };

  try {
    // 1. the site: clear what stands where the design has blocks or room
    for (const s of plan.air) { if (stop()) return stats; const p = new Vec3(s.x, s.y, s.z); if (!roomy(bot.blockAt(p))) { if (await clear(bot, p, protect, scaffold)) stats.cleared++; } }
    // 2. the foundation, from the bottom of each hole up
    for (const f of plan.foundation) {
      if (stop()) return stats;
      if (!noGround(bot.blockAt(new Vec3(f.x, f.top, f.z)))) continue; // ground, or a lid somebody has put on a shaft
      let bottom = f.top;
      while (bottom > f.top - 8 && noGround(bot.blockAt(new Vec3(f.x, bottom - 1, f.z)))) bottom--;
      for (let y = bottom; y <= f.top; y++) {
        const there = bot.blockAt(new Vec3(f.x, y, f.z)); if (!noGround(there)) continue;
        if (!isEmpty(there)) { if (!(await clear(bot, new Vec3(f.x, y, f.z), protect, scaffold))) continue; stats.cleared++; }
        if (without(f.block)) return stats;
        await placeOne({ x: f.x, y, z: f.z, block: f.block, props: {}, part: 'the foundation' });
      }
    }
    const waiting = new Set();
    // What the server refused is set again before the next row is begun, and before the last of it is used up: left for
    // the end, a floor kept its holes while the stone for them went into the walls.
    let missed = []; let row = null;
    const goBack = async () => { const l = missed; missed = []; for (const m of l) { if (stop()) return; if (!matches(bot.blockAt(new Vec3(m.b.x, m.b.y, m.b.z)), m.b) && (inv(bot)[itemFor(m.b.block)] ?? 0) > 0 && !(await placeOne(m.b)) && m.n < 4) missed.push({ b: m.b, n: m.n + 1 }); } };
    // 3. the blocks, in the design's order: floor, walls from the bottom up, openings, roof, decoration
    for (const b of plan.blocks) { if (stop()) return stats; if (b.auto) continue;
      const at = `${b.phase} ${b.y}`; if (missed.length && (at !== row || (inv(bot)[itemFor(b.block)] ?? 0) <= missed.filter((m) => m.b.block === b.block).length)) await goBack();
      row = at;
      if (!matches(bot.blockAt(new Vec3(b.x, b.y, b.z)), b)) {
        if (CAN_WAIT.has(b.group)) { // its place is cleared, and the work goes on without it
          if ((inv(bot)[itemFor(b.block)] ?? 0) === 0) { if (!isEmpty(bot.blockAt(new Vec3(b.x, b.y, b.z)))) await clear(bot, new Vec3(b.x, b.y, b.z), protect, scaffold); waiting.add(b.block); continue; }
        } else if (without(b.block)) return stats;
      }
      if (!(await placeOne(b)) && !stop()) missed.push({ b, n: 1 });
    }
    if (missed.length) await goBack();
    if (waiting.size) { without([...waiting][0]); return stats; }
    // 4. work that follows the ground
    const cp = columnPlan(bot, plan.columns);
    for (const c of plan.columns.filter((c) => !c.after).concat(plan.columns.filter((c) => c.after))) {
      if (stop()) return stats;
      if (columnDone(bot, c, cp)) { stats.already++; continue; }
      if (c.block === 'farmland' ? !hoe() && without('hoe') : without(c.block)) return stats;
      if (c.mode === 'replace_top') {
        const g = groundAt(bot, c.x, c.z, c.near_y, null, c.own);
        if (g == null) { stats.failed.push({ x: c.x, z: c.z, block: c.block, why: 'no ground found' }); continue; }
        if (c.block === 'farmland') { if (await till(new Vec3(c.x, g, c.z))) stats.placed++; else stats.failed.push({ x: c.x, y: g, z: c.z, block: 'farmland', why: `${bot.blockAt(new Vec3(c.x, g, c.z))?.name} cannot be tilled, or something stands on it` }); continue; }
        if (bot.blockAt(new Vec3(c.x, g, c.z))?.name !== c.block) { await clear(bot, new Vec3(c.x, g, c.z), protect, scaffold); await placeOne({ x: c.x, y: g, z: c.z, block: c.block, props: c.props ?? {}, part: c.part }); }
        continue;
      }
      const p = cp.get(c);
      if (!p) { stats.failed.push({ x: c.x, z: c.z, block: c.block, why: 'no ground found' }); continue; }
      for (const [i, b] of p.stack.entries()) {
        const y = p.ground + 1 + i;
        const cur = bot.blockAt(new Vec3(c.x, y, c.z))?.name;
        if (cur === b) continue;
        if (SOWN[b]) { if (await sow(new Vec3(c.x, y - 1, c.z), SOWN[b], b)) stats.placed++; else stats.failed.push({ x: c.x, y, z: c.z, block: b, why: 'it could not be sown there' }); continue; }
        if (!isEmpty(bot.blockAt(new Vec3(c.x, y, c.z)))) await clear(bot, new Vec3(c.x, y, c.z), protect, scaffold); // a gate where a post must go, or the like
        await placeOne({ x: c.x, y, z: c.z, block: b, props: b === c.block ? (c.props ?? {}) : {}, part: i === p.stack.length - 1 ? c.part : `${c.part}, raised where the ground drops` });
      }
    }
    // 5. check every block against the design and repair, a few rounds
    for (let round = 1; round <= REPAIR_ROUNDS; round++) {
      if (stop()) return stats;
      const wrong = plan.blocks.filter((b) => !matches(bot.blockAt(new Vec3(b.x, b.y, b.z)), b));
      const inWay = plan.air.filter((s) => !roomy(bot.blockAt(new Vec3(s.x, s.y, s.z))));
      // scaffolding from this run, and any left from an earlier run that was stopped: scaffold-kind blocks above
      // the ground near the building that the design does not have
      for (const p of leftovers(bot, plan, a.y, want)) scaffolds.add(p);
      const extra = [...scaffolds].map((k) => k.split(',').map(Number)).filter(([x, y, z]) => SCAFFOLD.includes(bot.blockAt(new Vec3(x, y, z))?.name) && !want.has(`${x},${y},${z}`));
      stats.rounds = round;
      if (!wrong.length && !inWay.length && !extra.length) break;
      for (const s of inWay) { if (stop()) return stats; await clear(bot, new Vec3(s.x, s.y, s.z), protect, scaffold); }
      for (const b of wrong) {
        if (stop()) return stats;
        if (b.auto) { const lower = comesWith(plan.blocks, b); if (matches(bot.blockAt(new Vec3(b.x, b.y, b.z)), b)) continue; if (lower) { await clear(bot, new Vec3(lower.x, lower.y, lower.z), protect, scaffold); if (await placeOne(lower, `${lower.part} (repaired)`)) stats.repaired++; } continue; }
        if (await placeOne(b, `${b.part} (repaired)`)) stats.repaired++;
      }
      // scaffolding comes down from the top
      for (const [x, y, z] of extra.sort((p, q) => q[1] - p[1])) { if (stop()) return stats; if (await clear(bot, new Vec3(x, y, z), protect, scaffold)) scaffolds.delete(`${x},${y},${z}`); }
    }
  } finally {
    bot.setControlState('sneak', false);
    bot.removeListener('blockPlaced', onPlaced);
    for (const it of designItems) reserved.delete(it);
  }
  stats.wrong = plan.blocks.filter((b) => !matches(bot.blockAt(new Vec3(b.x, b.y, b.z)), b)).length;
  stats.failed = stats.failed.filter((f) => bot.blockAt(new Vec3(f.x, f.y ?? 0, f.z))?.name !== f.block).slice(-10);
  // what is left and why: one built sixteen times on a ladder with nothing behind it, and was only ever told "not finished"
  const told = notPlaced(plan.blocks.filter((b) => !b.auto && !matches(bot.blockAt(new Vec3(b.x, b.y, b.z)), b)), stats.failed, bot);
  if (told && !stats.out_of && !bot.interrupt_code) { skills.log(bot, told); stats.stuck = stats.failed.length > 0; }
  return stats;
}

/** Which blocks of the design do not stand, and what was in the way, in words. @param {any[]} wrong @param {any[]} failed */
export function notPlaced(wrong, failed, bot = null) {
  if (!wrong.length) return null;
  const by = new Map();
  for (const b of wrong) { const f = failed.find((x) => x.x === b.x && x.y === b.y && x.z === b.z); const held = bot && whyNotHeld(bot, b.block, new Vec3(b.x, b.y, b.z)); const why = held ? held : f ? f.why.replace(/ at \(-?\d+, -?\d+, -?\d+\)/g, ' there').replace(/[.\s]+$/, '') : 'no reason seen'; const k = `${b.block}|${why}`; by.set(k, [...(by.get(k) ?? []), b]); }
  const parts = [...by].slice(0, 5).map(([k, l]) => { const [block, why] = k.split('|'); return `${l.length} ${block} (${l[0].part}) at ${l.slice(0, 4).map((b) => `${b.x} ${b.y} ${b.z}`).join(', ')}${l.length > 4 ? ' and more' : ''}: ${why}`; });
  return `Not as drawn yet: ${parts.join('; ')}. Building again places the same blocks: where one cannot stand as it is drawn, something there or the drawing has to change first.`;
}

/** Scaffold-kind blocks standing above the ground within 3 blocks of the building that the design does not have. */
function leftovers(bot, plan, groundY, want) {
  if (!plan.blocks.length) return [];
  const xs = plan.blocks.map((b) => b.x); const zs = plan.blocks.map((b) => b.z);
  const foundation = new Set(plan.foundation.map((f) => `${f.x},${f.z}`));
  const out = [];
  for (let x = Math.min(...xs) - 3; x <= Math.max(...xs) + 3; x++) for (let z = Math.min(...zs) - 3; z <= Math.max(...zs) + 3; z++) {
    for (let y = groundY + 1; y <= plan.size.top + 1; y++) {
      if (want.has(`${x},${y},${z}`) || plan.by_hand?.some((b) => b.x === x && b.y === y && b.z === z)) continue;
      if (y === groundY && foundation.has(`${x},${z}`)) continue;
      if (SCAFFOLD.includes(bot.blockAt(new Vec3(x, y, z))?.name)) out.push(`${x},${y},${z}`);
    }
  }
  return out;
}

/** How far the world is from the design: the blocks that are not right yet. */
export function progress(bot, a) {
  const plan = planFor(bot, a);
  if (plan.questions.length) return null;
  const right = plan.blocks.filter((b) => matches(bot.blockAt(new Vec3(b.x, b.y, b.z)), b)).length;
  return { right, total: plan.blocks.length };
}

/**
 * What each column of a fence or wall must look like on this ground: on a slope a post reaches as high as its
 * neighbours' ground plus the height, so nothing can step over where the ground drops. A gate stays at its own
 * ground, so it can be walked through; the posts beside it rise to it. Returns per column: ground, and the blocks
 * from the ground up (the fill block, the work itself on top).
 */
export function columnPlan(bot, columns) {
  const ground = new Map();
  const skipOf = (c) => [c.block, c.fill].filter(Boolean);
  for (const c of columns) if (c.mode === 'on_ground') ground.set(c, groundBelow(bot, c, skipOf(c)));
  const out = new Map();
  for (const c of columns) {
    if (c.mode !== 'on_ground') continue;
    const g = ground.get(c);
    if (g == null) { out.set(c, null); continue; }
    let top = g + (c.height ?? 1);
    if (c.line && !c.gate) {
      for (const n of columns) {
        if (n === c || n.line !== c.line || n.mode !== 'on_ground' || Math.max(Math.abs(n.x - c.x), Math.abs(n.z - c.z)) !== 1) continue;
        const gn = ground.get(n);
        if (gn != null) top = Math.max(top, gn + (c.height ?? 1));
      }
    }
    const stack = [];
    for (let y = g + 1; y <= top; y++) stack.push(y === top ? c.block : (c.fill ?? c.block));
    out.set(c, { ground: g, stack });
  }
  return out;
}

/** The ground under a column, below any of the work already standing on it. */
function groundBelow(bot, c, skip) {
  for (let y = c.near_y + 8; y >= c.near_y - 8; y--) {
    const b = bot.blockAt(new Vec3(c.x, y, c.z));
    if (b && !isEmpty(b) && !/leaves|_log$/.test(b.name) && !skip.includes(b.name)) return y;
  }
  return null;
}

/** Whether a column of ground-following work (path, wall, fence, garden) is there in the world, as columnPlan says. */
export function columnDone(bot, c, cp = columnPlan(bot, [c])) {
  const at = (y) => bot.blockAt(new Vec3(c.x, y, c.z))?.name;
  if (c.mode === 'replace_top') { const g = groundAt(bot, c.x, c.z, c.near_y, null, c.own); return g != null && (at(g) === c.block || (c.bare && c.block === 'farmland' && at(g) === 'dirt')); } // a strip to walk on between the rows dries out by itself
  const p = cp.get(c);
  if (!p) return false;
  if (!p.stack.every((b, i) => at(p.ground + 1 + i) === b)) return false;
  return ![c.block, c.fill].includes(at(p.ground + 1 + p.stack.length)); // nothing of it above the top
}

/** How many scaffold blocks still stand round the building. */
export function scaffoldLeft(bot, a, plan = planFor(bot, a)) {
  return leftovers(bot, plan, a.y, new Map(plan.blocks.map((b) => [key(b), b]))).length;
}
