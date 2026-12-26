// Carrying out a design (prompt 02b, steps 3 to 5 and 7): prepare the site, lay the foundation, place every block
// in an order that works, with scaffolding where it cannot reach, then compare every block with the design and
// repair the differences. Each placed block is reported with the part of the design it belongs to.
//
// Nothing is kept between runs but the design and where it stands: building again compiles the same blocks,
// skips what is already right and does the rest. So stopping, a crash or missing materials only pause it.
import pf from 'mineflayer-pathfinder';
import Vec3 from 'vec3';
import * as skills from '../../src/agent/library/skills.js';
import { compile } from './compile.js';
import { blockInfo } from './info.js';
import { placeOriented, matches, isEmpty, itemFor, REACH } from './place.js';

const SCAFFOLD = ['dirt', 'cobblestone', 'cobbled_deepslate', 'netherrack', 'andesite', 'diorite', 'granite', 'tuff'];
const REPAIR_ROUNDS = 3;
const key = (p) => `${p.x},${p.y},${p.z}`;
const inv = (bot) => { const c = {}; for (const it of bot.inventory.items()) c[it.name] = (c[it.name] ?? 0) + it.count; return c; };

let infoCache = null;
const info = (bot) => (infoCache ??= blockInfo(bot.version));

export function planFor(bot, a) {
  return compile(a.design, { x: a.x, y: a.y, z: a.z, facing: a.facing }, info(bot));
}

/** The ground at a column: the top block that is not empty, near the height given. */
function groundAt(bot, x, z, nearY, skip = null) {
  for (let y = nearY + 6; y >= nearY - 8; y--) {
    const b = bot.blockAt(new Vec3(x, y, z));
    if (b && !isEmpty(b) && !/leaves|_log$/.test(b.name) && b.name !== skip) return y;
  }
  return null;
}

/** Every block the design will need here, counted on the site: the foundation and the ground-following work too. */
export function materialsNeeded(bot, plan) {
  const need = {};
  const add = (b, n = 1) => { const it = itemFor(b); need[it] = (need[it] ?? 0) + n; };
  for (const b of plan.blocks) if (!b.auto && !matches(bot.blockAt(new Vec3(b.x, b.y, b.z)), b)) add(b.block);
  for (const f of plan.foundation) {
    let n = 0;
    for (let y = f.top; y > f.top - 8; y--) { const b = bot.blockAt(new Vec3(f.x, y, f.z)); if (!b || !isEmpty(b)) break; n++; }
    if (n) add(f.block, n);
  }
  for (const c of plan.columns) add(c.block, c.height ?? 1);
  return need;
}

export function missingMaterials(bot, plan) {
  const have = inv(bot);
  return Object.entries(materialsNeeded(bot, plan)).filter(([k, v]) => (have[k] ?? 0) < v).map(([k, v]) => `${v - (have[k] ?? 0)} more ${k}`);
}

/** Pathfinder movements that never break a block of the design that is already right. */
function movementsFor(bot, protect, scaffold) {
  const m = new pf.Movements(bot);
  m.canDig = true;
  m.allow1by1towers = !!scaffold;
  m.scafoldingBlocks = scaffold ? [bot.registry.itemsByName[scaffold].id] : [];
  m.allowParkour = false;
  m.exclusionAreasBreak.push((b) => (protect.has(key(b.position)) ? 1000 : 0));
  return m;
}

/** Walk until the spot is within reach, without standing in it. */
async function approach(bot, pos, protect, scaffold) {
  const eye = () => bot.entity.position.offset(0, bot.entity.eyeHeight ?? 1.62, 0);
  const inside = () => { const f = bot.entity.position.floored(); return (f.x === pos.x && f.z === pos.z && (f.y === pos.y || f.y + 1 === pos.y)); };
  if (eye().distanceTo(pos.offset(0.5, 0.5, 0.5)) <= REACH - 0.4 && !inside()) return true;
  bot.pathfinder.setMovements(movementsFor(bot, protect, scaffold));
  const goal = new pf.goals.GoalCompositeAll([new pf.goals.GoalNear(pos.x, pos.y, pos.z, 3), new pf.goals.GoalInvert(new pf.goals.GoalNear(pos.x, pos.y, pos.z, 1))]);
  const watch = setInterval(() => { if (bot.interrupt_code) bot.pathfinder.stop(); }, 200);
  try { await bot.pathfinder.goto(goal); } catch { /* checked below */ } finally { clearInterval(watch); }
  return eye().distanceTo(pos.offset(0.5, 0.5, 0.5)) <= REACH && !inside();
}

async function clear(bot, pos) {
  const b = bot.blockAt(pos);
  if (!b || isEmpty(b) || b.name === 'bedrock') return true;
  await skills.breakBlockAt(bot, pos.x, pos.y, pos.z);
  return isEmpty(bot.blockAt(pos));
}

/**
 * Builds the design. Returns a summary. Throws only when the body cannot go on; a stop leaves it half done, which
 * the next run continues.
 * @param {any} bot @param {{design:object, x:number, y:number, z:number, facing:string, build_id?:string|number}} a
 */
export async function build(bot, a) {
  const plan = planFor(bot, a);
  if (plan.questions.length) throw new Error(`The design leaves open: ${plan.questions.join(' ')}`);
  const emit = bot.inhabitant?.emit ?? (() => {});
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
  const reserved = bot.reserved_blocks ?? (bot.reserved_blocks = new Map());
  for (const it of designItems) reserved.set(it, Date.now() + 3600_000); // Mindcraft's own paths do not build with them

  const placeOne = async (b, reason = b.part) => {
    const pos = new Vec3(b.x, b.y, b.z);
    if (matches(bot.blockAt(pos), b)) { protect.add(key(b)); stats.already++; return true; }
    if (!isEmpty(bot.blockAt(pos))) { if (!(await clear(bot, pos))) return false; stats.cleared++; }
    if (!(await approach(bot, pos, protect, scaffold))) return false;
    placing = true;
    try {
      await placeOriented(bot, b);
      protect.add(key(b));
      stats.placed++;
      emit('block_placed', { x: b.x, y: b.y, z: b.z, block: b.block, part: reason, build_id: buildId, kind: a.design.kind, purpose: a.design.purpose ?? null });
      return true;
    } catch (e) { stats.failed.push({ ...pos, block: b.block, why: e.message.slice(0, 160) }); return false; } finally { placing = false; }
  };

  try {
    // 1. the site: clear what stands where the design has blocks or room
    for (const s of plan.air) { if (stop()) return stats; const p = new Vec3(s.x, s.y, s.z); if (!isEmpty(bot.blockAt(p))) { if (await clear(bot, p)) stats.cleared++; } }
    // 2. the foundation, from the bottom of each hole up
    for (const f of plan.foundation) {
      if (stop()) return stats;
      let bottom = f.top;
      while (bottom > f.top - 8 && isEmpty(bot.blockAt(new Vec3(f.x, bottom - 1, f.z)))) bottom--;
      for (let y = bottom; y <= f.top; y++) {
        if (!isEmpty(bot.blockAt(new Vec3(f.x, y, f.z)))) continue;
        await placeOne({ x: f.x, y, z: f.z, block: f.block, props: {}, part: 'the foundation' });
      }
    }
    // 3. the blocks, in the design's order: floor, walls from the bottom up, openings, roof, decoration
    for (const b of plan.blocks) { if (stop()) return stats; if (!b.auto) await placeOne(b); }
    // 4. work that follows the ground
    for (const c of plan.columns.filter((c) => !c.after).concat(plan.columns.filter((c) => c.after))) {
      if (stop()) return stats;
      if (columnDone(bot, c)) { stats.already++; continue; }
      // the ground under what stands on it already: a wall half built is not ground
      const g = groundAt(bot, c.x, c.z, c.near_y, c.mode === 'on_ground' ? c.block : null);
      if (g == null) { stats.failed.push({ x: c.x, z: c.z, block: c.block, why: 'no ground found' }); continue; }
      if (c.mode === 'replace_top') {
        if (bot.blockAt(new Vec3(c.x, g, c.z))?.name !== c.block) { await clear(bot, new Vec3(c.x, g, c.z)); await placeOne({ x: c.x, y: g, z: c.z, block: c.block, props: c.props ?? {}, part: c.part }); }
      } else for (let h = 1; h <= (c.height ?? 1); h++) await placeOne({ x: c.x, y: g + h, z: c.z, block: c.block, props: c.props ?? {}, part: c.part });
    }
    // 5. check every block against the design and repair, a few rounds
    for (let round = 1; round <= REPAIR_ROUNDS; round++) {
      if (stop()) return stats;
      const wrong = plan.blocks.filter((b) => !matches(bot.blockAt(new Vec3(b.x, b.y, b.z)), b));
      const inWay = plan.air.filter((s) => !isEmpty(bot.blockAt(new Vec3(s.x, s.y, s.z))));
      // scaffolding from this run, and any left from an earlier run that was stopped: scaffold-kind blocks above
      // the ground near the building that the design does not have
      for (const p of leftovers(bot, plan, a.y, want)) scaffolds.add(p);
      const extra = [...scaffolds].map((k) => k.split(',').map(Number)).filter(([x, y, z]) => SCAFFOLD.includes(bot.blockAt(new Vec3(x, y, z))?.name) && !want.has(`${x},${y},${z}`));
      stats.rounds = round;
      if (!wrong.length && !inWay.length && !extra.length) break;
      for (const s of inWay) { if (stop()) return stats; await clear(bot, new Vec3(s.x, s.y, s.z)); }
      for (const b of wrong) {
        if (stop()) return stats;
        if (b.auto) { const lower = plan.blocks.find((x) => x.block === b.block && !x.auto && x.x === b.x && x.z === b.z && x.y === b.y - 1); if (lower) { await clear(bot, new Vec3(lower.x, lower.y, lower.z)); if (await placeOne(lower, `${lower.part} (repaired)`)) stats.repaired++; } continue; }
        if (await placeOne(b, `${b.part} (repaired)`)) stats.repaired++;
      }
      // scaffolding comes down from the top
      for (const [x, y, z] of extra.sort((p, q) => q[1] - p[1])) { if (stop()) return stats; if (await clear(bot, new Vec3(x, y, z))) scaffolds.delete(`${x},${y},${z}`); }
    }
  } finally {
    bot.removeListener('blockPlaced', onPlaced);
    for (const it of designItems) reserved.delete(it);
  }
  stats.wrong = plan.blocks.filter((b) => !matches(bot.blockAt(new Vec3(b.x, b.y, b.z)), b)).length;
  stats.failed = stats.failed.slice(-10);
  return stats;
}

/** Scaffold-kind blocks standing above the ground within 3 blocks of the building that the design does not have. */
function leftovers(bot, plan, groundY, want) {
  if (!plan.blocks.length) return [];
  const xs = plan.blocks.map((b) => b.x); const zs = plan.blocks.map((b) => b.z);
  const foundation = new Set(plan.foundation.map((f) => `${f.x},${f.z}`));
  const out = [];
  for (let x = Math.min(...xs) - 3; x <= Math.max(...xs) + 3; x++) for (let z = Math.min(...zs) - 3; z <= Math.max(...zs) + 3; z++) {
    for (let y = groundY + 1; y <= plan.size.top + 1; y++) {
      if (want.has(`${x},${y},${z}`)) continue;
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

/** Whether a column of ground-following work (path, wall, fence, garden) is there in the world. */
export function columnDone(bot, c) {
  const at = (y) => bot.blockAt(new Vec3(c.x, y, c.z))?.name;
  if (c.mode === 'replace_top') { const g = groundAt(bot, c.x, c.z, c.near_y); return g != null && at(g) === c.block; }
  // standing on the ground: exactly `height` blocks of it on the ground
  const g = groundAt(bot, c.x, c.z, c.near_y, c.block);
  if (g == null) return false;
  for (let h = 1; h <= (c.height ?? 1); h++) if (at(g + h) !== c.block) return false;
  return at(g + (c.height ?? 1) + 1) !== c.block;
}

/** How many scaffold blocks still stand round the building. */
export function scaffoldLeft(bot, a, plan = planFor(bot, a)) {
  return leftovers(bot, plan, a.y, new Map(plan.blocks.map((b) => [key(b), b]))).length;
}
