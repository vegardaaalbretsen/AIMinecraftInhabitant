// Growing things and getting animals to come along. The body could kill and collect, but not till, sow or harvest, and
// an animal only came on a lead, which nobody had: whoever wanted food tomorrow had to go and find it again.
// What is grown or kept, how much and where is for the mind to say.
import Vec3 from 'vec3';
import * as skills from '../src/agent/library/skills.js';
import { inv, has, dist } from './helpers.js';
import { FOODS, seenAnimals } from './animals.js';

export const CROPS = { wheat_seeds: ['wheat', 7], beetroot_seeds: ['beetroots', 3], carrot: ['carrots', 7], potato: ['potatoes', 7], melon_seeds: ['melon_stem', 7], pumpkin_seeds: ['pumpkin_stem', 7] };
const RIPE = Object.fromEntries(Object.entries(CROPS).filter(([s]) => !/melon|pumpkin/.test(s)).map(([seed, [crop, age]]) => [crop, { seed, age }]));
const TILLS = /^(grass_block|dirt|dirt_path)$/;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const between = (n, lo, hi, other) => Math.min(hi, Math.max(lo, Math.round(n ?? other)));
const loose = (b) => !!b && b.boundingBox === 'empty' && !/water|lava/.test(b.name);
const ageOf = (b) => Number(b?.getProperties?.()?.age ?? 0);

/** The ground of a column near a height: what one can till, with air or grass over it. */
function soilAt(blockAt, x, y, z) {
  for (const dy of [0, -1, 1, -2, 2]) { const p = new Vec3(x, y + dy, z); const b = blockAt(p); if (b && (TILLS.test(b.name) || b.name === 'farmland') && loose(blockAt(p.offset(0, 1, 0)))) return p; }
  return null;
}
/** Water within four blocks at the same height or one higher keeps the soil moist. */
export function watered(blockAt, p) {
  for (let x = -4; x <= 4; x++) for (let z = -4; z <= 4; z++) for (const y of [0, 1]) { const b = blockAt(p.offset(x, y, z)); if (b?.name === 'water' || String(b?.getProperties?.()?.waterlogged) === 'true') return true; }
  return false;
}
/** The cells of a bed that can be sown, row by row to and fro. */
export function rows(blockAt, a) {
  const w = between(a.width, 1, 15, 3); const l = between(a.length, 1, 15, 3); const out = [];
  for (let i = 0; i < l; i++) for (let j = 0; j < w; j++) { const p = soilAt(blockAt, Math.floor(a.x) + (i % 2 ? w - 1 - j : j), Math.floor(a.y), Math.floor(a.z) + i); if (p) out.push(p); }
  return out;
}
const hoe = (bot) => bot.inventory.items().find((i) => i.name.endsWith('_hoe')) ?? null;
const cropsSeen = (bot) => bot.findBlocks({ matching: (b) => !!b && b.name in RIPE, maxDistance: 32, count: 400 }).map((p) => bot.blockAt(p)).filter(Boolean);
const ripe = (b) => ageOf(b) >= RIPE[b.name].age;
async function reach(bot, p) { if (dist(bot, p.offset(0.5, 1, 0.5)) > 3.6) await skills.goToPosition(bot, p.x, p.y + 1, p.z, 2); return dist(bot, p.offset(0.5, 1, 0.5)) <= 4.6; }
async function sowAt(bot, soil, seed) {
  const it = bot.inventory.items().find((i) => i.name === seed); if (!it) return false;
  await bot.equip(it, 'hand'); await bot.activateBlock(bot.blockAt(soil), new Vec3(0, 1, 0)); await wait(200);
  return bot.blockAt(soil.offset(0, 1, 0))?.name === CROPS[seed][0];
}

/** Straight on without the pathfinder, which goes round gates. */
async function walkTo(bot, p, near = 0.5, ms = 5000) {
  const t = Date.now(); const gap = () => Math.hypot(p.x - bot.entity.position.x, p.z - bot.entity.position.z);
  try { while (gap() > near && Date.now() - t < ms && !bot.interrupt_code) { await bot.lookAt(new Vec3(p.x, bot.entity.position.y + 1.6, p.z), true); bot.setControlState('forward', true); await wait(80); } } finally { bot.setControlState('forward', false); }
  return gap() <= near + 0.4;
}
const isOpen = (b) => String(b?.getProperties?.()?.open) === 'true';
async function setGate(bot, p, open) { const b = bot.blockAt(p); if (/_fence_gate$/.test(b?.name ?? '') && isOpen(b) !== open) { await bot.activateBlock(b); await wait(350); } }

export const GROWING = {
  sow: {
    description: 'Till ground and sow it: a bed of width (east) by length (south) blocks, up to 15 by 15, its north-west corner at x y z, where y is the height of the ground itself. seed is what it carries: wheat_seeds, beetroot_seeds, carrot, potato, melon_seeds or pumpkin_seeds. Needs a hoe for ground that is not tilled yet, and one seed for each block; it sows as much as it has. Water within 4 blocks of every part makes it grow two to three times as fast; it needs light, also at night, and creatures walk over what is not fenced in. A bed is ripe after one to three days.',
    args: { seed: 'string', x: 'number', y: 'number', z: 'number', width: 'number?', length: 'number?' }, timeout_s: 400, retry_when: ['inventory', 'place'],
    needs: (bot, a) => {
      const miss = []; if (!CROPS[a.seed]) return [`something to sow (${Object.keys(CROPS).join(', ')}); ${a.seed} is none`];
      if (!has(bot, a.seed)) miss.push(`${a.seed} in its inventory${/seeds$/.test(a.seed) ? ' (wheat_seeds fall now and then from short_grass that is broken)' : ''}`);
      const far = dist(bot, new Vec3(a.x, a.y, a.z)) > 48; const cells = far ? [] : rows((p) => bot.blockAt(p), a);
      if (!far && !cells.length) miss.push(`grass_block, dirt or farmland with nothing on it at ${a.x} ${a.y} ${a.z}`);
      if (cells.some((p) => bot.blockAt(p).name !== 'farmland') && !hoe(bot)) miss.push('a hoe');
      return miss;
    },
    run: async (bot, a) => {
      const at = (p) => bot.blockAt(p); if (dist(bot, new Vec3(a.x, a.y, a.z)) > 32) await skills.goToPosition(bot, a.x, a.y + 1, a.z, 4);
      a._sown = 0; let tilled = 0; let dry = 0; let standing = 0; let failed = 0; const crop = CROPS[a.seed][0];
      for (const p of rows(at, a)) {
        if (bot.interrupt_code || !has(bot, a.seed)) break; const over = p.offset(0, 1, 0);
        if (Object.values(CROPS).some(([c]) => c === at(over)?.name)) { standing++; continue; }
        if (!(await reach(bot, p))) { failed++; continue; }
        if (at(over)?.name !== 'air') await skills.breakBlockAt(bot, over.x, over.y, over.z);
        if (at(p)?.name !== 'farmland') { const h = hoe(bot); if (!h) break; await bot.equip(h, 'hand'); await bot.activateBlock(at(p), new Vec3(0, 1, 0)); await wait(200); if (at(p)?.name === 'farmland') tilled++; }
        if (await sowAt(bot, p, a.seed)) { a._sown++; if (!watered(at, p)) dry++; } else failed++;
      }
      if (!a._sown && !failed && standing) skills.log(bot, `Something grows on all ${standing} blocks of it already.`);
      return { sown: a._sown, crop, tilled, ...(standing ? { already_growing: standing } : {}), ...(dry ? { without_water_near: dry, told: `${dry} of the ${a._sown} blocks sown have no water within four blocks at their height: they grow slowly there, and the earth dries out` } : {}), ...(failed ? { failed } : {}) };
    },
    done: (_bot, a) => a._sown > 0,
  },
  harvest: {
    description: 'Take in what is ripe among the crops it has seen within 32 blocks, pick it up, and sow the same again from what it gives. crop is wheat, carrots, potatoes or beetroots; all of them if left out. What is not ripe is left to grow.',
    args: { crop: 'string?' }, timeout_s: 400, retry_when: ['inventory', 'sight', 'time'],
    needs: (bot, a) => {
      const all = cropsSeen(bot).filter((b) => !a.crop || b.name === a.crop || b.name === `${a.crop}s` || b.name === `${a.crop}es`); if (all.some(ripe)) return [];
      return [all.length ? `something ripe: the furthest grown of the ${all.length} plants it sees is at ${Math.max(...all.map((b) => Math.round((100 * ageOf(b)) / RIPE[b.name].age)))} of 100` : `ripe ${a.crop ?? 'crops'} it has seen within 32 blocks`];
    },
    run: async (bot, a) => {
      const all = cropsSeen(bot).filter((b) => (!a.crop || b.name === a.crop || b.name === `${a.crop}s` || b.name === `${a.crop}es`) && ripe(b)); a._cut = 0; let sown = 0; const cut = [];
      while (all.length && !bot.interrupt_code) {
        all.sort((p, q) => dist(bot, p.position) - dist(bot, q.position)); const b = all.shift(); const soil = b.position.offset(0, -1, 0);
        if (!(await reach(bot, soil))) continue; const now = bot.blockAt(b.position); if (now?.name !== b.name) continue;
        try { await bot.dig(now, true); } catch { continue; } a._cut++; cut.push([soil, RIPE[b.name].seed]);
        await wait(150); if (has(bot, RIPE[b.name].seed) && await sowAt(bot, soil, RIPE[b.name].seed)) { sown++; cut.pop(); }
      }
      if (!bot.interrupt_code) { await skills.pickupNearbyItems(bot); for (const [soil, seed] of cut) { if (bot.interrupt_code || !has(bot, seed)) break; if (await reach(bot, soil) && await sowAt(bot, soil, seed)) sown++; } }
      return { harvested: a._cut, sown_again: sown };
    },
    done: (_bot, a) => a._cut > 0,
  },
  lure: {
    description: 'Get animals to follow it to x y z with what they eat held in the hand, with no lead: every grown or young one of that kind within 6 blocks comes along at walking pace. When the place is inside a fence with a gate, it opens the gate, leads them in, goes out again and shuts it behind them. food is chosen from what it carries if left out.',
    args: { animal: 'string', x: 'number', y: 'number', z: 'number', food: 'string?' }, timeout_s: 420, retry_when: ['inventory', 'creatures'],
    needs: (bot, a) => {
      const miss = []; const eats = FOODS[a.animal]; if (!eats || /^(wolf|cat|fox|bee|horse|donkey|llama)$/.test(a.animal)) return [`an animal that follows food; a ${a.animal} does not`];
      if (!eats.some((f) => has(bot, f))) miss.push(`food a ${a.animal} eats (${eats.join(' or ')})`);
      if (!seenAnimals(bot, a.animal).length) miss.push(`a ${a.animal} it can see`); return miss;
    },
    run: async (bot, a) => {
      const eats = FOODS[a.animal]; const food = a.food && eats.includes(a.food) && has(bot, a.food) ? a.food : eats.find((f) => has(bot, f)); const goal = new Vec3(Math.floor(a.x), Math.floor(a.y), Math.floor(a.z)); a._in = 0;
      const hold = async () => { if (bot.heldItem?.name !== food) await bot.equip(bot.inventory.items().find((i) => i.name === food), 'hand'); };
      const first = seenAnimals(bot, a.animal)[0]; if (dist(bot, first.position) > 3) await skills.goToPosition(bot, Math.floor(first.position.x), Math.floor(first.position.y), Math.floor(first.position.z), 2);
      if (bot.interrupt_code) return; await hold(); await wait(1200);
      const flock = seenAnimals(bot, a.animal).filter((e) => dist(bot, e.position) <= 7).map((e) => e.id); const alive = () => flock.map((id) => bot.entities[id]).filter(Boolean); const nearest = () => Math.min(...alive().map((e) => dist(bot, e.position)));
      const gates = bot.findBlocks({ point: goal, matching: (b) => /_fence_gate$/.test(b?.name ?? ''), maxDistance: 12, count: 1 }); const gate = gates[0] ?? null; let outside = null; let within = null;
      if (gate) { const f = bot.blockAt(gate).getProperties().facing; const v = /north|south/.test(f) ? new Vec3(0, 0, 1) : new Vec3(1, 0, 0); const [p, q] = [gate.plus(v), gate.minus(v)]; [within, outside] = p.distanceTo(goal) < q.distanceTo(goal) ? [p, q] : [q, p]; }
      const to = outside ?? goal; let lost = 0;
      // leg by leg, never further ahead than they follow
      while (dist(bot, to.offset(0.5, 0, 0.5)) > 1.6 && !bot.interrupt_code && lost < 4 && alive().length) {
        const me = bot.entity.position; const d = Math.hypot(to.x - me.x, to.z - me.z); const s = Math.min(1, 5 / Math.max(d, 0.1)); const leg = s === 1 ? to : new Vec3(Math.floor(me.x + (to.x - me.x) * s), 0, Math.floor(me.z + (to.z - me.z) * s));
        const before = dist(bot, to); if (s === 1) await skills.goToPosition(bot, to.x, to.y, to.z, 1); else await legTo(bot, leg); await hold();
        for (let i = 0; i < 12 && nearest() > 4 && !bot.interrupt_code; i++) await wait(300);
        if (nearest() > 6) { const e = alive().sort((p, q) => dist(bot, p.position) - dist(bot, q.position))[0]; if (e) await skills.goToPosition(bot, Math.floor(e.position.x), Math.floor(e.position.y), Math.floor(e.position.z), 2); lost++; await hold(); await wait(800); } else if (before - dist(bot, to) < 0.5) lost++;
      }
      if (bot.interrupt_code) return; const mid = (p) => p.offset(0.5, 0, 0.5);
      if (gate && dist(bot, mid(outside)) < 3) {
        await setGate(bot, gate, true); await walkTo(bot, mid(outside), 0.3); await walkTo(bot, mid(within), 0.3); await walkTo(bot, mid(goal), 0.8); await hold();
        const v = within.minus(gate); const inside = (e) => (e.position.x - gate.x - 0.5) * v.x + (e.position.z - gate.z - 0.5) * v.z > 0.7;
        for (let i = 0; i < 50 && !bot.interrupt_code && !alive().filter((e) => e.position.distanceTo(gate) < 14).every(inside); i++) await wait(300);
        const free = bot.inventory.items().find((i) => !eats.includes(i.name)); if (free) await bot.equip(free, 'hand'); else await bot.unequip('hand').catch(() => {}); // they lose interest and stay
        await wait(1500); await walkTo(bot, mid(within), 0.35); await walkTo(bot, mid(outside), 0.3); await setGate(bot, gate, false);
        a._in = alive().filter(inside).length; if (a._in < flock.length) skills.log(bot, `${flock.length - a._in} of the ${flock.length} that followed did not come in; they are outside the gate, and can be led in as well.`);
        return { followed: flock.length, inside: a._in, gate_shut: !isOpen(bot.blockAt(gate)) };
      }
      a._in = alive().filter((e) => e.position.distanceTo(goal) <= 6).length; return { followed: flock.length, there: a._in };
    },
    done: (_bot, a) => a._in > 0,
  },
};

/** One leg over the ground: only the direction is given, the height is what it finds. */
async function legTo(bot, p) {
  const y = Math.floor(bot.entity.position.y);
  for (const dy of [0, 1, -1, 2, -2, 3, -3]) { const f = new Vec3(p.x, y + dy, p.z); if (loose(bot.blockAt(f)) && loose(bot.blockAt(f.offset(0, 1, 0))) && bot.blockAt(f.offset(0, -1, 0))?.boundingBox === 'block') return skills.goToPosition(bot, f.x, f.y, f.z, 1); }
  return skills.goToPosition(bot, p.x, y, p.z, 2);
}
