// Its own house as a shelter. Under fire the reflexes walled it in where it stood, with earth, in the middle of its own
// floor. Whoever is shot at indoors shuts the door and stops the hole the arrows come through, and then the house is it.
import Vec3 from 'vec3';
import * as skills from '../src/agent/library/skills.js';

const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const FAR = 14; const UP = 8; const DOWN = 3; // blocks: how far a room of it is followed; stairs down are no way in from outside
const HOSTILE = /zombie|husk|drowned|skeleton|stray|bogged|creeper|spider|pillager|vindicator|evoker|witch|slime|ravager|phantom|enderman|silverfish|vex/;
const PLUGS = ['cobblestone', 'cobbled_deepslate', 'stone', 'dirt', 'andesite', 'diorite', 'granite', 'oak_planks', 'birch_planks', 'spruce_planks'];

/**
 * Looks round the room it stands in: which cells are under its own roof, and where one can walk out from under it.
 * @param {(p:any)=>any} blockAt @param {{x:number,y:number,z:number}} me @param {(x:number,y:number,z:number)=>boolean} built whether a block of its building belongs there
 */
export function lookRound(blockAt, me, built) {
  const at = (x, y, z) => blockAt(new Vec3(x, y, z)); const door = (b) => /_door$/.test(b?.name ?? ''); const key = (x, y, z) => `${x},${y},${z}`;
  const isOpen = (b) => { const o = b?.getProperties?.().open; return o === true || o === 'true'; };
  const free = (b) => !!b && b.boundingBox !== 'block' && !door(b); const roofed = (x, y, z) => { for (let h = 1; h <= UP; h++) if (built(x, y + h, z) && at(x, y + h, z)?.boundingBox === 'block') return true; return false; };
  const cells = new Set([key(me.x, me.y, me.z)]); const queue = [[me.x, me.y, me.z]]; const doors = new Map(); const ways = new Map(); let open = false;
  while (queue.length) {
    const [x, y, z] = queue.pop();
    for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0]]) {
      const [a, b, c] = [x + dx, y + dy, z + dz]; const k = key(a, b, c); if (cells.has(k)) continue; const block = at(a, b, c);
      if (door(block)) { if (isOpen(block)) doors.set(`${a},${c}`, { x: a, y: at(a, b - 1, c)?.name === block.name ? b - 1 : b, z: c }); continue; }
      if (!free(block) || b < me.y - DOWN || Math.abs(a - me.x) > FAR || Math.abs(c - me.z) > FAR || b > me.y + UP) continue;
      if (roofed(a, b, c)) { cells.add(k); queue.push([a, b, c]); continue; }
      open = true;
      // a doorway: walls of it on both sides. Anything wider is no hole but a missing wall
      if (dy === 0 && SIDES.slice(0, 3).some(([sx, sz], i) => i !== 1 && [[sx, sz], [-sx, -sz]].every(([p, q]) => { const w = at(x + p, y, z + q); return w?.boundingBox === 'block' || door(w); }))) ways.set(key(x, y, z), { x, y, z });
    }
  }
  return { cells, doors: [...doors.values()], ways: [...ways.values()].sort((p, q) => p.y - q.y), open };
}

/** bot.inhabitant.house: what the reflexes ask. Needs installLeftovers, which knows what it has built. */
export function installHouse(bot) {
  const mine = () => bot.inhabitant?.leftovers; let seen = { at: 0, v: false };
  const indoors = () => { try { return !!mine()?.indoors?.(); } catch { return false; } };
  const look = () => lookRound((p) => bot.blockAt(p, false), bot.entity.position.offset(0, 0.01, 0).floored(), (x, y, z) => mine().isOwn({ position: { x, y, z } }));
  const enemies = () => Object.values(bot.entities).filter((e) => e !== bot.entity && e.isValid !== false && HOSTILE.test(e.name ?? '') && e.position.distanceTo(bot.entity.position) < 32);
  const within = (cells) => enemies().filter((e) => { const p = e.position.offset(0, 0.01, 0).floored(); return cells.has(`${p.x},${p.y},${p.z}`); });
  /** In its own house, with every way in shut and nobody hostile inside. */
  const shut = () => {
    if (Date.now() - seen.at < 400) return seen.v; let v = false;
    if (indoors()) { const r = look(); v = !r.open && !r.doors.length && !within(r.cells).length; }
    seen = { at: Date.now(), v }; return v;
  };
  const near = async (p) => { if (bot.entity.position.distanceTo(new Vec3(p.x + 0.5, p.y, p.z + 0.5)) > 3.8) await skills.goToPosition(bot, p.x, p.y, p.z, 2); };
  const has = (re) => bot.inventory.items().find((i) => re.test(i.name))?.name; const plug = () => PLUGS.find((n) => has(new RegExp(`^${n}$`)));
  const put = async (name, p) => { if (!name || bot.interrupt_code) return false; await near(p); return skills.placeBlock(bot, name, p.x, p.y, p.z, 'side', true); };
  let running = null; let failed = 0;
  /** One at a time: two reflexes that both shut the house pull it to and fro between the holes. */
  const closeUp = () => (running ??= closing().then((ok) => { if (!ok) failed = Date.now(); return ok; }).finally(() => { running = null; }));
  /** Something is after it at home, seen or not (hunger, water and fire are no reason to shut a door), and the house stands open: shut it before anything else. If that has just not worked, the other reflexes have their turn. */
  const underFire = () => Date.now() - failed > 8000 && indoors() && !shut() && (Date.now() - (bot.lastDamageTime ?? 0) < 4000 ? enemies().length > 0 || (bot.food > 0 && !bot.entity.isInWater && !((bot.entity.metadata?.[0] ?? 0) & 1)) : !!skills.archerInSight(bot, 24) || enemies().some((e) => e.position.distanceTo(bot.entity.position) < 10 && bot.canSeeEntity?.(e))) && !within(look().cells).length;
  const closing = async () => {
    const begun = Date.now(); const on = () => !bot.interrupt_code && Date.now() - begun < 20_000;
    for (let round = 0; round < 2 && on(); round++) {
      for (const d of look().doors) { if (!on()) break; await near(d); const b = bot.blockAt(new Vec3(d.x, d.y, d.z)); if (/_door$/.test(b?.name ?? '') && String(b.getProperties().open) === 'true') { try { await bot.activateBlock(b); await new Promise((r) => setTimeout(r, 250)); } catch { /* next round */ } } }
      if (!look().open) break;
      const foe = enemies()[0]?.position ?? bot.entity.position; const from = (g) => foe.distanceTo(new Vec3(g.x, g.y, g.z));
      for (const g of mine().gone().filter((o) => o.distance <= 12).sort((p, q) => from(p) - from(q)).slice(0, 12)) { if (!on()) break; if (await put(has(new RegExp(`^${g.block}$`)) ?? plug(), g)) mine().keep({ ...g, block: bot.blockAt(new Vec3(g.x, g.y, g.z))?.name ?? g.block }); }
      for (const w of look().ways) {
        if (!on()) break; const v = new Vec3(w.x, w.y, w.z); if (bot.blockAt(v)?.boundingBox === 'block' || /_door$/.test(bot.blockAt(v)?.name ?? '')) continue;
        const low = bot.blockAt(v.offset(0, -1, 0))?.boundingBox === 'block' && bot.blockAt(v.offset(0, 1, 0))?.boundingBox !== 'block'; const me = bot.entity.position.floored();
        if (me.x === w.x && me.z === w.z) { const back = [...look().cells].map((k) => k.split(',').map(Number)).find(([x, y, z]) => y === w.y && Math.abs(x - w.x) + Math.abs(z - w.z) === 2 && bot.blockAt(new Vec3(x, y - 1, z))?.boundingBox === 'block'); if (back) await skills.goToPosition(bot, ...back, 0.5); }
        await put((low && has(/^(?!iron_).*_door$/)) || plug(), w); // a door where a door goes, and else whatever it carries
      }
    }
    seen.at = 0; return shut();
  };
  bot.inhabitant = { ...(bot.inhabitant ?? {}), house: { indoors, shut, closeUp, underFire, look: () => ({ ...look(), hostile: within(look().cells).map((e) => e.name) }) } };
}
