// What the character can perceive right now: only what a player standing in its place could see or feel.
import { whereIs } from './interface.js';
import Vec3 from 'vec3';
import { canSeeEntity, noticesPlayer } from './known.js';
import { scan } from './scan.js';
import { darkSpots, glow, GLOWS } from './light.js';
import { furnitureOf } from './spots.js';
import { placesToDig } from './footing.js';
import { leftoversTold } from './leftovers.js';
import { closedSpace, makeable, oreLeft } from './possible.js';
import { FRAMES, frameItem, customNameOf, isSign, signLines, entityMeta } from './things.js';

const WOOL = ['white', 'orange', 'magenta', 'light_blue', 'yellow', 'lime', 'pink', 'gray', 'light_gray', 'cyan', 'purple', 'blue', 'brown', 'green', 'red', 'black'];

export const SEE_BLOCKS = 24;   // blocks: how far it looks for block types
export const SEE_ENTITIES = 32; // blocks: how far it notices creatures and players
export const SEE_READ = 16;    // blocks: how far it can read a sign
export const SEE_FAR = 64;      // blocks: how far it notices kinds of blocks it does not have close by
// Too common to be worth naming far away; the near scan still reports them.
const GROUND = new Set(['stone', 'dirt', 'grass_block', 'snow', 'snow_block', 'sand', 'gravel', 'water', 'deepslate', 'short_grass', 'tall_grass', 'andesite', 'diorite', 'granite', 'tuff', 'netherrack', 'sandstone', 'powder_snow', 'ice', 'packed_ice']);

/** @param {any} bot @param {(e:any)=>boolean} isHostile @param {{blocks?:boolean}} [o] blocks:false skips the block scan, which is the slow part */
export function perceive(bot, isHostile, { blocks: scanBlocks = true } = {}) {
  const me = bot.entity;
  const head = me.position.offset(0, me.eyeHeight ?? 1.62, 0);

  // Block types around it, and further away one of each kind that is not close by: a tree line, a cliff, a lake.
  // Only blocks it can see or has seen (known.js).
  const { near, far } = scanBlocks ? scan(bot, { near: SEE_BLOCKS, far: SEE_FAR, ground: GROUND, seenAt: bot.inhabitant.seenAt, known: bot.inhabitant.known }) : { near: [], far: {} };
  const blocks = {}; const signs = [];
  for (const { name, distance, ...at } of near) {
    const d = Math.round(distance * 10) / 10;
    if (d <= SEE_READ && /sign$/.test(name)) { const b = bot.blockAt(new Vec3(at.x, at.y, at.z)); if (isSign(b)) signs.push({ ...at, distance: d, lines: signLines(b) }); }
    const e = blocks[name] ?? (blocks[name] = { count: 0, nearest: null });
    e.count++;
    if (!e.nearest || d < e.nearest.distance) e.nearest = { ...at, distance: d };
  }

  // Creatures, players and dropped items in its line of sight.
  const entities = [];
  for (const e of Object.values(bot.entities)) {
    if (e === me || !e.position) continue;
    const d = e.position.distanceTo(me.position);
    if (d > SEE_ENTITIES) continue; const plain = canSeeEntity(bot, head, e);
    if (!plain && !(e.type === 'player' && noticesPlayer(bot, head, e))) continue;
    const item = e.name === 'item' ? safe(() => e.getDroppedItem()?.name) : undefined;
    const seen = {
      id: e.id, kind: e.type, name: e.type === 'player' ? e.username : (item ? `item:${item}` : e.name),
      hostile: safe(() => isHostile(e)) ?? false,
      distance: Math.round(d * 10) / 10,
      x: Math.round(e.position.x), y: Math.round(e.position.y), z: Math.round(e.position.z),
    };
    if (item) { seen.count = safe(() => e.getDroppedItem()?.count) ?? 1; const by = bot.inhabitant?.threwBy?.(e.id); if (by) seen.from = by; }
    if (!plain) seen.behind = true; // only the name shows, over or through what is between
    const called = e.type !== 'player' ? safe(() => customNameOf(bot, e)) : null;
    if (called) seen.called = called; // a name tag over it
    if (safe(() => entityMeta(bot, e, 'baby'))) seen.young = true;
    if (e.name === 'sheep') { const w = Number(safe(() => entityMeta(bot, e, 'wool')) ?? 0); seen.wool = w & 0x10 ? 'sheared' : WOOL[w & 0x0f]; }
    const holder = safe(() => bot.inhabitant?.leashHolder?.(e));
    if (holder != null) seen.lead = holder === me.id ? 'on its lead' : (bot.entities[holder]?.name === 'leash_knot' ? 'tied to a post' : 'on a lead');
    if (FRAMES.includes(e.name)) {
      const s = e.position.floored();
      Object.assign(seen, { x: s.x, y: s.y, z: s.z, holds: safe(() => frameItem(bot, e)) ?? null });
    }
    entities.push(seen);
  }
  entities.sort((a, b) => a.distance - b.distance);

  const inventory = {}; const wear = {}; // wear: how many more blocks or blows its tools stand, of each kind together
  for (const it of bot.inventory.items()) inventory[it.name] = (inventory[it.name] ?? 0) + it.count;
  for (const it of bot.inventory.items()) if (it.maxDurability) wear[it.name] = (wear[it.name] ?? 0) + it.maxDurability - (it.durabilityUsed ?? 0);

  return {
    where: whereIs(bot),
    online: Object.keys(bot.players ?? {}).filter((n) => n !== bot.username && bot.players[n].gamemode !== 3), // who only looks on (a spectator) lives nowhere here; the list any player can call up
    health: bot.health, food: bot.food, saturation: bot.foodSaturation, oxygen: bot.oxygenLevel ?? null,
    is_day: bot.time?.isDay ?? null, raining: !!bot.isRaining, thundering: !!bot.isRaining && bot.thunderState > 0, sleeping: !!bot.isSleeping,
    furniture: safe(() => furnitureOf((p) => bot.blockAt(p, false), near)) ?? [], // each bed, table and chest by itself
    in_water: !!me.isInWater, on_ground: !!me.onGround,
    lit: !scanBlocks ? null : safe(() => darkSpots((p) => bot.blockAt(p, false), me.position.offset(0, 0.01, 0).floored(), !!bot.time?.isDay, (p) => bot.inhabitant?.recalls?.(p) != null, glow((p) => bot.blockAt(p, false), (bot.inhabitant?.remembered?.(GLOWS, 26) ?? []).slice(-40)))) ?? null,
    roof: roofAbove(bot), walled_in: walledIn(bot),
    closed_space: scanBlocks ? safe(() => closedSpace((p) => bot.blockAt(p, false), me.position.offset(0, 0.01, 0).floored(), (p) => [[0, -1, 0], [0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]].some(([x, y, z]) => bot.inhabitant?.recalls?.(p.offset(x, y, z)) != null) || !!bot.inhabitant?.canSeeSpot?.(p))) ?? null : null,
    can_make: scanBlocks ? safe(() => { const near = (n) => n in inventory || blocks[n]?.nearest?.distance <= 16; return makeable(bot, { table: near('crafting_table'), furnace: near('furnace') }); }) ?? null : null,
    leftovers: scanBlocks ? safe(() => leftoversTold(bot, near)) ?? null : null,
    own_building: scanBlocks ? safe(() => { const l = bot.inhabitant.leftovers; const g = l.gone(); return { indoors: l.indoors(), gone: g.length, some: g.slice(0, 8) }; }) ?? null : null,
    dig_from: scanBlocks ? safe(() => placesToDig(bot)) ?? [] : [],
    ore_left: scanBlocks ? safe(() => oreLeft(bot)) ?? {} : {},
    effects: Object.values(me.effects ?? {}).map((e) => bot.registry.effects?.[e.id]?.name).filter(Boolean), light: safe(() => bot.blockAt(me.position.floored())?.skyLight) ?? null,
    biome: safe(() => bot.registry.biomes[bot.blockAt(me.position.floored())?.biome?.id]?.name) ?? null,
    held: bot.heldItem?.name ?? null,
    armor: [5, 6, 7, 8].map((s) => bot.inventory.slots[s]?.name).filter(Boolean),
    food_carried: Object.entries(inventory).reduce((s, [n, c]) => s + (bot.registry.foodsByName[n]?.foodPoints ?? 0) * c, 0),
    inventory, wear, empty_slots: bot.inventory.emptySlotCount(),
    blocks, far, entities, signs: signs.sort((a, b) => a.distance - b.distance),
  };
}

/** The first solid block over its head, within 16 blocks, or null under open sky. */
function roofAbove(bot) {
  const p = bot.entity.position.floored();
  for (let dy = 2; dy <= 16; dy++) {
    const b = bot.blockAt(p.offset(0, dy, 0), false);
    if (b && b.boundingBox === 'block' && !b.transparent) return { block: b.name, height: dy };
  }
  return null;
}

/** Whether solid blocks close it in on every side and above, as after its reflex walled it in. */
function walledIn(bot) {
  const p = bot.entity.position.offset(0, 0.01, 0).floored();
  const solid = (x, y, z) => bot.blockAt(p.offset(x, y, z), false)?.boundingBox === 'block';
  return solid(0, 2, 0) && [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([x, z]) => solid(x, 0, z) && solid(x, 1, z));
}

export { canSeeEntity, noticesPlayer };

function safe(fn) { try { return fn(); } catch { return undefined; } }
