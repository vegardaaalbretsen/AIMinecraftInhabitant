// The skills the mind can ask for, wrapped around Mindcraft's own. Imported only after settings are set.
//
// The skill contract. Every skill states:
//   args       what it takes, with a type for each
//   needs      what must be true before it runs; returns the missing things, [] if none
//   run        does it, with Mindcraft's skills; may return details for the result
//   done       how the game shows that it is finished, read from the game itself, never from `run`'s answer
//   timeout_s  how long it may take; then it is stopped
// Stopping is the same for every skill: Mindcraft's interrupt, which every Mindcraft skill checks.
// Every skill ends in a SkillResult (interface.js) with a reason from FAIL_REASONS when it did not finish.
import { standsOn, besideIt, hiddenBy, dropBelow } from './digging.js';
import { FURNITURE } from './room.js';
import * as skills from '../src/agent/library/skills.js';
import * as mc from '../src/utils/mcdata.js';
import { isHostile } from '../src/agent/library/mobs.js';
import { perceive } from './perceive.js';
import Vec3 from 'vec3';

import { placeBed } from './bed.js';
import { GROWING } from './growing.js';
import { ANY } from './names.js';
import { NEEDS_ROOM, bedWays, overBed, roomWords } from './spots.js';
import { lacking, inv, has, dist, near, hostilesSeen, hostilesNear, isNight, item, block, NIGHT_FROM, NIGHT_TO } from './helpers.js';
import { EXPRESSIVE } from './expressive.js';
import { ANIMALS } from './animals.js';
import { SOCIAL } from './social.js';
import { CONTAINER_SKILLS, chestsFor, noChest } from './containers.js';
import { BUILD_SKILLS } from './build/skill.js';
import { SITE_SKILLS } from './build/site.js';
import { PHOTO_SKILLS } from './build/photo.js';
import { PROSPECT_SKILLS } from './prospect.js';
import { WAY_SKILLS } from './way.js';
import { FISHING } from './fishing.js';
import { OBTAIN } from './obtain.js';
import { LOOKUP } from './lookup.js';
import { GROUND_SKILLS } from './ground_find.js';
import { PATHWAY } from './pathway.js';
import { LEFTOVER_SKILLS } from './leftovers.js';
import { SEARCH_SKILLS } from './search.js';
import { SHELTER_SKILLS } from './shelter.js';
import { withStation } from './inside.js';
import { fell, isTrunk } from './tree.js';
import { keepDry, mineDry } from './dry.js';
import { collectOre, isOreName, oreBlock } from './vein.js';

let waited = false; // whether the last wait ended by itself

/** The blocks collectBlock also takes for a name, and the items they drop. Same rules as Mindcraft's collectBlock. */
export function collectTargets(bot, name) {
  const types = [name];
  if (['coal', 'diamond', 'emerald', 'iron', 'gold', 'lapis_lazuli', 'redstone'].includes(name)) types.push(oreBlock(name));
  for (const t of [...types]) if (t.endsWith('_ore') && !t.startsWith('deepslate_')) types.push(`deepslate_${t}`); // also when asked for `diamond`: deep down there is no other
  if (name === 'dirt') types.push('grass_block');
  if (name === 'cobblestone') types.push('stone');
  const drops = new Set([name]);
  for (const t of types) {
    for (const d of bot.registry.blocksByName[t]?.drops ?? []) {
      const id = typeof d === 'number' ? d : (d.drop?.id ?? d.drop);
      if (bot.registry.items[id]) drops.add(bot.registry.items[id].name);
    }
  }
  return { types, drops: [...drops] };
}

// retry_when: what has to change before a refused action (needs_missing) can have a different answer, besides
// where it stands and the day: 'inventory', 'sight' (block kinds seen), 'creatures' (hostiles seen), 'body'
// (health and food), 'time' (day or night). The mind's no-repeat rule reads it.
/** @type {Record<string, {description:string, args:Record<string,string>, timeout_s:number, retry_when:string[], needs:Function, run:Function, done:Function}>} */
/** What `store all` puts away: everything but what it was told to keep. */
const toStore = (bot, a) => { const keep = String(a.keep ?? '').split(/[,\s]+/).map((k) => k.replace(/^minecraft:/, '')); return Object.keys(inv(bot)).filter((n) => !keep.includes(n)); };

const worn = (bot) => [5, 6, 7, 8].map((s) => bot.inventory.slots[s]?.name).filter(Boolean);
const ARMOUR = /_(helmet|chestplate|leggings|boots)$/;
const wornBefore = new WeakMap(); // the arguments of a running craft -> what it wore when that began

/** The nearest bed it can lie down in; one with something on top only when there is no other. */
const goodBed = (bot) => { const at = (p) => bot.blockAt(p, false); const beds = bot.findBlocks({ matching: (b) => !!b && b.name.endsWith('_bed'), maxDistance: 32, count: 12 }).map((p) => bot.blockAt(p)).filter(Boolean); return beds.find((b) => !overBed(at, b.position)) ?? beds[0] ?? null; };

const SOON = 1200; // ticks: a minute before a bed takes anybody
export const SKILLS = {
  go_to: {
    description: 'Walk to a place. distance: how close is close enough.',
    args: { x: 'number', y: 'number', z: 'number', distance: 'number?' },
    timeout_s: 300, retry_when: [],
    needs: () => [],
    run: (bot, a) => skills.goToPosition(bot, a.x, a.y, a.z, a.distance ?? 2),
    done: (bot, a) => dist(bot, new Vec3(a.x, a.y, a.z)) <= (a.distance ?? 2) + 1.5,
  },
  collect: {
    description: 'Mine or pick up blocks of one kind that it has seen, and the items they drop. For ore: leave count out to take the whole vein, also what shows up behind it; with a count it stops at that many items. For logs: whole trees, also what the leaves hide, one after another until it has count.',
    args: { block: 'string', count: 'number?' },
    timeout_s: 300, retry_when: ['sight'],
    needs: (bot, a) => {
      if (!block(a.block) && !['coal', 'diamond', 'emerald', 'iron', 'gold', 'lapis_lazuli', 'redstone'].includes(a.block)) return [`a block called ${a.block}`];
      return near(bot, collectTargets(bot, a.block).types, 64) ? [] : [`a ${a.block} it has seen nearby`];
    },
    run: async (bot, a) => {
      if (isOreName(a.block)) {
        const name = oreBlock(a.block);
        return (a._vein = await keepDry(bot, () => collectOre(bot, name, collectTargets(bot, name).types, a.count)));
      }
      if (isTrunk(a.block)) return fell(bot, a.block, a.count ?? 1);
      const go = () => skills.collectBlock(bot, a.block, a.count ?? 1);
      return mineDry(a.block) ? keepDry(bot, go) : go();
    },
    done: (bot, a, before) => {
      if (a._vein && !a.count && a._vein.left_of_vein > 0) return false;
      const { drops } = collectTargets(bot, a.block);
      const now = inv(bot);
      return drops.reduce((s, d) => s + (now[d] ?? 0) - (before[d] ?? 0), 0) >= (a.count ?? 1);
    },
  },
  dig: {
    description: 'Break the one block at x y z, with the best tool it carries. Rock without a pickaxe goes too, by hand: 8 to 25 seconds a block, and it gives nothing. For shaping: a stair, a room, a doorway. A block of a building of its own is left alone, unless on_purpose is yes: to make a doorway or a window there, or to rebuild.',
    args: { x: 'number', y: 'number', z: 'number', on_purpose: 'string?' },
    timeout_s: 60, retry_when: [],
    needs: (bot, a) => {
      const b = bot.blockAt(new Vec3(a.x, a.y, a.z));
      if (!b) return [`the block at ${a.x} ${a.y} ${a.z} to be loaded`];
      // Asked before anything else: a refusal must not tell it what is behind a wall.
      if (bot.inhabitant?.canSeeSpot && !bot.inhabitant.canSeeSpot(b.position)) return [`to have seen the block at ${a.x} ${a.y} ${a.z}.${hiddenBy(bot, b.position)}`];
      if (['air', 'cave_air', 'void_air', 'water', 'lava'].includes(b.name)) return [`a block at ${a.x} ${a.y} ${a.z} (it is ${b.name})`];
      if (b.hardness == null || b.hardness < 0) return [`a block that can be broken (${b.name} cannot)`];
      if (a.on_purpose !== 'yes' && bot.inhabitant?.leftovers?.isOwn?.(b)) return [`on_purpose yes, for this is ${b.name} of its own building: broken, the building stands open there. go_to finds the way in and out by the door`];
      return [];
    },
    run: async (bot, a) => {
      const name = bot.blockAt(new Vec3(a.x, a.y, a.z))?.name ?? ''; const had = inv(bot)[name] ?? 0; const pause = (ms) => new Promise((r) => setTimeout(r, ms)); const p = new Vec3(a.x, a.y, a.z); const look = (q) => bot.blockAt(q, false);
      // nobody digs away the block under their own feet: one did, over a cave thirty blocks deep
      if (standsOn(bot.entity.position, p)) { const s = besideIt(look, p, bot.entity.position); if (s) await skills.goToPosition(bot, s.x, s.y, s.z, 0.3); if (standsOn(bot.entity.position, p) && dropBelow(look, p) > 3) { skills.log(bot, `It stands on that block and found no place beside it to stand on, and under it the ground is open: it would fall. From firm ground beside it, it can be broken.`); return; } }
      const broken = await skills.breakBlockAt(bot, a.x, a.y, a.z, true); const deep = broken ? dropBelow(look, p) : 0; if (deep > 3) skills.log(bot, `Under it the ground is open: ${deep >= 24 ? '24 blocks or more' : `${deep} blocks`} straight down.`);
      if (!broken || !FURNITURE.test(name) || !item(name)) return;
      // a bed or a chest is taken down to be used again: it is picked up, and if that fails it is said (Toto walked off without his bed)
      const got = () => (inv(bot)[name] ?? 0) > had; for (let i = 0; i < 6 && !got(); i++) await pause(150);
      if (!got() && !bot.interrupt_code) { await skills.pickupNearbyItems(bot); for (let i = 0; i < 6 && !got(); i++) await pause(150); }
      if (!got()) skills.log(bot, `The ${name} lies on the ground there and was NOT picked up; it is gone in five minutes.`);
    },
    done: (bot, a) => {
      const b = bot.blockAt(new Vec3(a.x, a.y, a.z));
      return !!b && (b.boundingBox === 'empty' || ['air', 'cave_air'].includes(b.name));
    },
  },
  craft: {
    description: 'Craft an item from what it carries, at a crafting table if the recipe needs one. count is how many pieces it wants (1 if left out); a recipe that gives several at once may leave a few more.',
    args: { item: 'string', count: 'number?' },
    timeout_s: 120, retry_when: ['inventory'],
    needs: (bot, a) => {
      if (ANY.test(a.item) && !item(a.item)) { // bed, planks, door: the kind it has the things for
        const kinds = Object.keys(bot.registry.itemsByName).filter((n) => n.endsWith(`_${a.item}`) && mc.getItemCraftingRecipes(n)?.length); const have = inv(bot);
        const short = (n) => Math.min(...mc.getItemCraftingRecipes(n).map((r) => Object.entries(r[0]).reduce((t, [k, c]) => t + Math.max(0, c - (have[k] ?? 0)), 0)));
        const best = kinds.sort((x, y) => short(x) - short(y))[0]; if (!best) return [`a recipe for ${a.item}`];
        if (short(best) > 0) return [`${lacking(mc.getItemCraftingRecipes(best), have, best)} (the kind of ${a.item} it is nearest to; all of one kind go into one)`]; a.item = best;
      }
      if (!item(a.item) || !mc.getItemCraftingRecipes(a.item)?.length) return [`a recipe for ${a.item}`];
      const id = mc.getItemId(a.item);
      if (bot.recipesFor(id, null, 1, null).length) return [];
      if (!bot.recipesFor(id, null, 1, true).length) return [lacking(mc.getItemCraftingRecipes(a.item), inv(bot), a.item)];
      return has(bot, 'crafting_table') || near(bot, 'crafting_table', 16) ? [] : ['a crafting_table, carried or nearby'];
    },
    run: async (bot, a) => {
      wornBefore.set(a, worn(bot)); const had = inv(bot)[a.item] ?? 0;
      const work = () => skills.craftRecipe(bot, a.item, batches(a.count, bot.recipesFor(mc.getItemId(a.item), null, 1, true)[0]?.result?.count));
      await (bot.recipesFor(mc.getItemId(a.item), null, 1, null).length ? work() : withStation(bot, 'crafting_table', work));
      // what comes off the table is in the pockets a moment later; looked for at once, a bed that was made counted as none
      if (!ARMOUR.test(a.item)) for (let i = 0; i < 25 && (inv(bot)[a.item] ?? 0) <= had; i++) await new Promise((r) => setTimeout(r, 100));
      // on its way from the table to the body it is in neither place for a moment
      if (ARMOUR.test(a.item)) for (let i = 0; i < 20 && !(worn(bot).includes(a.item) && !wornBefore.get(a).includes(a.item)) && !(i > 8 && inv(bot)[a.item]); i++) await new Promise((r) => setTimeout(r, 100));
    },
    // armour it has none of goes straight from the table onto its body
    done: (bot, a, before) => (inv(bot)[a.item] ?? 0) > (before[a.item] ?? 0) || (ARMOUR.test(a.item) && !wornBefore.get(a)?.includes(a.item) && worn(bot).includes(a.item)),
  },
  smelt: {
    description: 'Smelt or cook an item it carries in a furnace, with fuel it carries: ten seconds for each, at most 64 at a time in one furnace. With leave "yes" it puts them in and goes on with something else while they burn; empty_furnace takes them out later. Otherwise it stands there until all are done.',
    args: { item: 'string', count: 'number?', leave: 'string?' },
    timeout_s: 700, retry_when: ['inventory'],
    needs: (bot, a) => {
      const miss = [];
      if (!mc.isSmeltable(a.item)) miss.push(`${a.item} that can be smelted`);
      if (!has(bot, a.item, a.count ?? 1)) miss.push(`${a.count ?? 1} ${a.item}`);
      if ((a.count ?? 1) > 64) miss.push(`a count of 64 at most: a furnace takes no more at a time, and burns ${Math.ceil((a.count * 10) / 60)} minutes on ${a.count}. Several furnaces side by side, each left to burn, are done sooner`);
      if (!mc.getSmeltingFuel(bot)) miss.push('fuel');
      if (!has(bot, 'furnace') && !near(bot, 'furnace', 16)) miss.push('a furnace, carried or nearby');
      return miss;
    },
    run: (bot, a) => withStation(bot, 'furnace', async () => {
      const left = a.leave === 'yes'; const ok = await skills.smeltItem(bot, a.item, a.count ?? 1, near(bot, 'furnace', 16), !left);
      const p = left && ok && near(bot, 'furnace', 16)?.position;
      return p ? { told: `left to burn in the furnace at ${p.x} ${p.y} ${p.z}: done in ${(a.count ?? 1) * 10} seconds, and it lies there until somebody takes it out` } : undefined;
    }),
    done: (bot, a, before) => (inv(bot)[a.item] ?? 0) <= (before[a.item] ?? 0) - (a.count ?? 1),
  },
  empty_furnace: {
    description: 'Go to the nearest furnace it has seen and take out what is done, what is not yet, and the fuel.',
    args: {}, timeout_s: 60, retry_when: ['sight'],
    needs: (bot) => (near(bot, 'furnace', 32) ? [] : ['a furnace it has seen within 32 blocks']),
    run: (bot, a) => withStation(bot, 'furnace', async () => { a._ok = await skills.clearNearestFurnace(bot, near(bot, 'furnace', 32)); }),
    done: (_bot, a) => !!a._ok,
  },
  place: {
    description: 'Place a block it carries at a spot.',
    args: { block: 'string', x: 'number', y: 'number', z: 'number' },
    timeout_s: 120, retry_when: ['inventory'],
    needs: (bot, a) => {
      const miss = [];
      if (!has(bot, a.block)) miss.push(`a ${a.block} in its inventory`);
      const at = bot.blockAt(new Vec3(a.x, a.y, a.z));
      // What stands there is only said when it can be seen; otherwise it walks up and finds out.
      if (at && (bot.inhabitant?.known?.(at) ?? true) && !['air', 'cave_air', 'water', 'lava'].includes(at.name) && at.boundingBox !== 'empty') miss.push(at.name === a.block ? `anything to do at ${a.x} ${a.y} ${a.z}: ${a.block} stands there already, that place is filled` : `free space at ${a.x} ${a.y} ${a.z} (there is ${at.name})${NEEDS_ROOM.test(a.block) ? roomWords(bot, a.block, at.position) : ''}`);
      if (a.block.endsWith('_bed') && at && dist(bot, at.position) < 24 && !miss.length && !bedWays(bot, at.position).length) miss.push(`room for a bed at ${a.x} ${a.y} ${a.z}: it takes two free blocks end to end, with nothing on top of either${roomWords(bot, a.block, at.position)}`);
      return miss;
    },
    run: (bot, a) => (a.block.endsWith('_bed') ? placeBed(bot, a.block, new Vec3(a.x, a.y, a.z)) : skills.placeBlock(bot, a.block, a.x, a.y, a.z, 'bottom', true)),
    done: (bot, a) => {
      const at = bot.blockAt(new Vec3(a.x, a.y, a.z));
      const base = a.block.replace(/^(.*)_(torch)$/, '$2');
      return !!at && (at.name === a.block || at.name.includes(base));
    },
  },
  eat: {
    description: 'Eat something it carries. Without food named, the most filling food.',
    args: { food: 'string?' },
    timeout_s: 30, retry_when: ['inventory', 'body'],
    needs: (bot, a) => {
      const foods = Object.keys(inv(bot)).filter((n) => bot.registry.foodsByName[n]);
      if (a.food) return foods.includes(a.food) ? [] : [`${a.food} to eat`];
      if (!foods.length) return ['food'];
      return bot.food >= 20 ? ['hunger (it is full)'] : [];
    },
    run: async (bot, a) => {
      const name = a.food ?? Object.keys(inv(bot)).filter((n) => bot.registry.foodsByName[n]).sort((x, y) => bot.registry.foodsByName[y].foodPoints - bot.registry.foodsByName[x].foodPoints)[0];
      a._ate = name;
      const had = inv(bot)[name] ?? 0; const ok = await skills.consume(bot, name);
      // the server takes the item out of the hand a moment after the last bite
      for (let i = 0; ok && i < 10 && (inv(bot)[name] ?? 0) >= had; i++) await new Promise((r) => setTimeout(r, 100));
      return ok;
    },
    done: (bot, a, before) => (inv(bot)[a._ate] ?? 0) < (before[a._ate] ?? 0),
  },
  sleep: {
    description: 'Sleep in a bed it has seen, until morning. Only at night or in a thunderstorm (in the last minute before night it goes to its bed and waits beside it), with no hostile creature within 8 blocks, and only in a bed with the block above it free. One that can walk up to a sleeper wakes it with a blow. Afterwards it wakes there when it dies.',
    args: {},
    timeout_s: 720, retry_when: ['sight', 'time'],
    needs: (bot) => {
      const miss = [];
      const t = NIGHT_FROM - (bot.time?.timeOfDay ?? 0); if (!isNight(bot) && !(t > 0 && t <= SOON)) { miss.push(`night or a thunderstorm${t > 0 ? `: no bed takes anybody by day, and it is ${t < 1200 ? `${Math.max(1, Math.round(t / 20))} seconds` : `${Math.round(t / 1200)} minutes`} yet until one does` : ''}`); }
      const bed = goodBed(bot); if (!bed) miss.push('a bed it has seen nearby');
      const o = bed && overBed((p) => bot.blockAt(p, false), bed.position); if (o) miss.push(`one free block above the bed at ${bed.position.x} ${bed.position.y} ${bed.position.z}: ${o.name} at ${o.x} ${o.y} ${o.z} lies right on it, and nobody can sleep under that. Dig that block away, or take the bed up and set it where it stands free${roomWords(bot, bed.name, bed.position)}`);
      return miss;
    },
    run: async (bot, a) => {
      const bed = goodBed(bot);
      a._bed = bed ? { x: bed.position.x, y: bed.position.y, z: bed.position.z } : null;
      a._slept = false;
      // evening: it goes to its bed and sits by it until it can lie down, instead of asking again every few seconds
      if (!isNight(bot) && bed) { bot.modes?.pause?.('unstuck'); await skills.goToPosition(bot, bed.position.x, bed.position.y, bed.position.z, 2); for (let i = 0; i < 180 && !isNight(bot) && !bot.interrupt_code; i++) await new Promise((r) => setTimeout(r, 500)); if (bot.interrupt_code) return; await new Promise((r) => setTimeout(r, 500)); }
      const onSleep = () => { a._slept = true; }; let told = null; const onTold = (m) => { told = String(m); };
      bot.on('sleep', onSleep); bot.on('actionBar', onTold); // why not, in the game's own words
      try { await skills.goToBed(bot, bed); } finally { bot.off('sleep', onSleep); bot.off('actionBar', onTold); }
      if (!a._slept && told) skills.log(bot, `The game says: ${told}`);
      for (let i = 0; i < 20 && bot.isSleeping; i++) await new Promise((r) => setTimeout(r, 100)); // the server says a moment later that it is up
      return { bed: a._bed };
    },
    done: (bot, a) => a._slept && !bot.isSleeping,
  },
  drop: {
    description: 'Throw away items it carries, to have room or because they are worth nothing to it. count is how many, all of them if left out. They lie on the ground a few steps off, where anybody can pick them up, and are gone for good after five minutes.',
    args: { item: 'string', count: 'number?' },
    timeout_s: 30, retry_when: ['inventory', 'place'],
    needs: (bot, a) => (has(bot, a.item) ? [] : [`${a.item} in its inventory`]),
    run: async (bot, a) => {
      // thrown where there is room for it to fly, or it would walk into it again
      const me = bot.entity.position.offset(0, 0.01, 0).floored(); const open = (x, z) => [0, 1].every((y) => bot.blockAt(me.offset(x, y, z))?.boundingBox === 'empty');
      const room = ([x, z]) => [1, 2, 3].findIndex((i) => !open(x * i, z * i)) + 4 * [1, 2, 3].every((i) => open(x * i, z * i));
      const [x, z] = [[1, 0], [-1, 0], [0, 1], [0, -1]].sort((p, q) => room(q) - room(p))[0];
      await bot.lookAt(bot.entity.position.offset(x * 4, 1.6, z * 4), true);
      await skills.discard(bot, a.item, a.count ?? -1); await new Promise((r) => setTimeout(r, 900));
      // in a narrow place it bounces back to its feet, and it steps away before it can be picked up again
      if (Object.values(bot.entities).some((e) => e.name === 'item' && e.position.distanceTo(bot.entity.position) < 2.5)) await skills.moveAway(bot, 5);
      await new Promise((r) => setTimeout(r, 1700)); // by then what lies too near is back in its pockets
    },
    done: (bot, a, before) => (inv(bot)[a.item] ?? 0) < (before[a.item] ?? 0),
  },
  store: {
    description: 'Put items it carries into a chest it has seen: the one at x y z, or without them the nearest that has room. count -1 means all of that item. With item "all" it puts away everything it carries at once, except the items named in keep, separated by commas.',
    args: { item: 'string', count: 'number?', keep: 'string?', x: 'number?', y: 'number?', z: 'number?' },
    timeout_s: 120, retry_when: ['inventory', 'sight'],
    needs: (bot, a) => {
      const miss = [];
      if (a.item === 'all' ? !toStore(bot, a).length : !has(bot, a.item)) miss.push(a.item === 'all' ? 'anything to put away' : `${a.item} in its inventory`);
      if (!chestsFor(bot, a, skills).length) miss.push(noChest(a));
      return miss;
    },
    run: async (bot, a) => {
      const chest = chestsFor(bot, a, skills);
      if (a.item !== 'all') return skills.putInChest(bot, a.item, a.count ?? -1, chest);
      for (const n of toStore(bot, a)) { if (bot.interrupt_code || !(await skills.putInChest(bot, n, -1, chest))) break; }
    },
    done: (bot, a, before) => (a.item === 'all' ? !toStore(bot, a).length : (inv(bot)[a.item] ?? 0) < (before[a.item] ?? 0)),
  },
  take: {
    description: 'Take items out of a chest it has seen: the one at x y z, or without them the chests within 16 blocks, looked through nearest first until it is found.',
    args: { item: 'string', count: 'number?', x: 'number?', y: 'number?', z: 'number?' },
    timeout_s: 120, retry_when: ['sight'],
    needs: (bot, a) => (chestsFor(bot, a, skills).length ? [] : [noChest(a)]),
    run: (bot, a) => skills.takeFromChest(bot, a.item, a.count ?? -1, chestsFor(bot, a, skills)),
    done: (bot, a, before) => (inv(bot)[a.item] ?? 0) > (before[a.item] ?? 0),
  },
  defend: {
    description: 'Fight the hostile creatures within 16 blocks until none are left. leave_at is the health at which it breaks off and gets away from them (10 when it is not given): it can still be hit on the way.',
    args: { leave_at: 'number?' },
    timeout_s: 120, retry_when: ['creatures'],
    needs: (bot) => (hostilesNear(bot, 16).length ? [] : ['a hostile creature within 16 blocks']),
    run: async (bot, a) => {
      const leave = Math.min(19, Math.max(1, a.leave_at ?? 10));
      a._won = await skills.defendSelf(bot, 16, leave);
      // broken off among them it stood still until it was asked again, and was hit meanwhile
      if (!a._won && !bot.interrupt_code && bot.health < leave && hostilesNear(bot, 16).length) await skills.avoidEnemies(bot, 24, 20);
    },
    done: (bot, a) => (a._won && hostilesSeen(bot, 6).length === 0) || hostilesNear(bot, 16).length === 0,
  },
  flee: {
    description: 'Run away from the hostile creatures it can see.',
    args: { distance: 'number?' },
    timeout_s: 60, retry_when: ['creatures'],
    needs: (bot) => (hostilesSeen(bot, 24).length ? [] : ['a hostile creature it can see']),
    run: (bot, a) => skills.avoidEnemies(bot, a.distance ?? 16, 45),
    done: (bot) => hostilesSeen(bot, 12).length === 0,
  },
  wait: {
    description: 'Stand still and let time pass, for at most 60 seconds. It ends early when a hostile creature comes close or something hurts it.',
    args: { seconds: 'number' },
    timeout_s: 70, retry_when: ['creatures', 'body'],
    needs: (bot) => (!skills.isSafe(bot) && hostilesSeen(bot, 16).length ? ['no hostile creature close by'] : []),
    run: async (bot, a) => {
      waited = false;
      bot.modes.pause('unstuck'); // standing still is the point: it walked him out of his closed hole at night, to a zombie
      const until = Date.now() + Math.min(60, Math.max(1, a.seconds)) * 1000; const health = bot.health; const t0 = Date.now();
      let ended = 'the time was up';
      while (Date.now() < until && !bot.interrupt_code) {
        if (bot.health < health) { ended = 'it was hurt'; break; }
        if (!skills.isSafe(bot) && hostilesSeen(bot, 16).length) { ended = 'a hostile creature came close'; break; }
        // staring at an enderman's head angers it, and somebody standing still stares at whatever walks into view
        if (bot.entity.pitch > -0.5 && perceive(bot, () => false, { blocks: false }).entities.some((e) => e.name === 'enderman')) await bot.look(bot.entity.yaw, -0.6, true);
        await new Promise((r) => setTimeout(r, 250));
      }
      waited = !bot.interrupt_code; // a reflex cut it off otherwise
      return { seconds: Math.round((Date.now() - t0) / 1000), ended };
    },
    done: () => waited,
  },
  look_around: {
    description: 'Turn around slowly and look, so it sees what is on every side.',
    args: {},
    timeout_s: 20, retry_when: [],
    needs: () => [],
    run: async (bot) => {
      const yaw0 = bot.entity.yaw;
      for (let i = 1; i <= 8 && !bot.interrupt_code; i++) {
        await bot.look(yaw0 + (i * Math.PI) / 4, i % 2 ? -0.3 : 0.2, false);
        await new Promise((r) => setTimeout(r, 400));
      }
      return { block_types_seen: Object.keys(perceive(bot, isHostile).blocks).length };
    },
    done: () => true,
  },
  ...EXPRESSIVE,
  ...ANIMALS, ...GROWING,
  ...SOCIAL,
  ...CONTAINER_SKILLS,
  ...BUILD_SKILLS, ...SITE_SKILLS,
  ...PHOTO_SKILLS,
  ...PROSPECT_SKILLS,
  ...WAY_SKILLS, ...LEFTOVER_SKILLS, ...FISHING, ...PATHWAY, ...OBTAIN, ...LOOKUP, ...GROUND_SKILLS,
  ...SEARCH_SKILLS,
  ...SHELTER_SKILLS,
};

/** Checks the arguments against a skill's declared types. Returns what is wrong, or null. */
export function checkArgs(skill, args) {
  for (const [k, t] of Object.entries(skill.args)) {
    const optional = t.endsWith('?');
    const type = t.replace('?', '');
    const v = args?.[k];
    if (v == null) { if (!optional) return `${k} is missing`; continue; }
    if (typeof v !== type || (type === 'number' && !Number.isFinite(v))) return `${k} must be a ${type}`;
  }
  return null;
}

/** What the mind is told about the skills: name, description, arguments. Needs are checked by the body. */
export function describeSkills() {
  return Object.entries(SKILLS).map(([name, s]) => ({ name, description: s.description, args: s.args, timeout_s: s.timeout_s, retry_when: s.retry_when }));
}

export { inv, isHostile };

/** How often a recipe is made for so many pieces. Mindcraft counts recipes: 120 slabs became 384, and 20 planks 80. */
export const batches = (pieces, each) => Math.max(1, Math.ceil((pieces ?? 1) / Math.max(1, each ?? 1)));
