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
import * as skills from '../src/agent/library/skills.js';
import * as mc from '../src/utils/mcdata.js';
import { isHostile } from '../src/agent/library/mobs.js';
import { perceive } from './perceive.js';
import Vec3 from 'vec3';

const NIGHT_FROM = 12542; // a player can sleep from this time of day ...
const NIGHT_TO = 23459;   // ... until this one, or in a thunderstorm

const inv = (bot) => { const c = {}; for (const it of bot.inventory.items()) c[it.name] = (c[it.name] ?? 0) + it.count; return c; };
const has = (bot, name, n = 1) => (inv(bot)[name] ?? 0) >= n;
const dist = (bot, p) => bot.entity.position.distanceTo(p);
const near = (bot, names, range) => {
  const list = Array.isArray(names) ? names : [names];
  const pos = bot.findBlocks({ matching: (b) => !!b && list.some((n) => (n.endsWith('*') ? b.name.endsWith(n.slice(0, -1)) : b.name === n)), maxDistance: range, count: 1 });
  return pos.length ? bot.blockAt(pos[0]) : null;
};
const hostilesSeen = (bot, range) => perceive(bot, isHostile, { blocks: false }).entities.filter((e) => e.hostile && e.distance <= range);
const isNight = (bot) => { const t = bot.time?.timeOfDay ?? 0; return (t >= NIGHT_FROM && t <= NIGHT_TO) || bot.thunderState > 0; };
const item = (name) => mc.getItemId(name) != null;
const block = (name) => mc.getBlockId(name) != null;

/** The blocks collectBlock also takes for a name, and the items they drop. Same rules as Mindcraft's collectBlock. */
function collectTargets(bot, name) {
  const types = [name];
  if (['coal', 'diamond', 'emerald', 'iron', 'gold', 'lapis_lazuli', 'redstone'].includes(name)) types.push(`${name}_ore`);
  if (name.endsWith('ore')) types.push(`deepslate_${name}`);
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
    description: 'Mine or pick up blocks of one kind that it has seen, and the items they drop.',
    args: { block: 'string', count: 'number?' },
    timeout_s: 300, retry_when: ['sight'],
    needs: (bot, a) => {
      if (!block(a.block) && !['coal', 'diamond', 'emerald', 'iron', 'gold', 'lapis_lazuli', 'redstone'].includes(a.block)) return [`a block called ${a.block}`];
      return near(bot, collectTargets(bot, a.block).types, 64) ? [] : [`a ${a.block} it has seen nearby`];
    },
    run: (bot, a) => skills.collectBlock(bot, a.block, a.count ?? 1),
    done: (bot, a, before) => {
      const { drops } = collectTargets(bot, a.block);
      const now = inv(bot);
      return drops.reduce((s, d) => s + (now[d] ?? 0) - (before[d] ?? 0), 0) >= (a.count ?? 1);
    },
  },
  dig: {
    description: 'Break the one block at x y z, with the best tool it carries. For shaping: a stair, a room, a doorway.',
    args: { x: 'number', y: 'number', z: 'number' },
    timeout_s: 60, retry_when: [],
    needs: (bot, a) => {
      const b = bot.blockAt(new Vec3(a.x, a.y, a.z));
      if (!b) return [`the block at ${a.x} ${a.y} ${a.z} to be loaded`];
      if (['air', 'cave_air', 'void_air', 'water', 'lava'].includes(b.name)) return [`a block at ${a.x} ${a.y} ${a.z} (it is ${b.name})`];
      if (!bot.inhabitant?.known?.(b)) return [`to have seen the block at ${a.x} ${a.y} ${a.z}`];
      if (b.hardness == null || b.hardness < 0) return [`a block that can be broken (${b.name} cannot)`];
      return [];
    },
    run: (bot, a) => skills.breakBlockAt(bot, a.x, a.y, a.z),
    done: (bot, a) => {
      const b = bot.blockAt(new Vec3(a.x, a.y, a.z));
      return !!b && (b.boundingBox === 'empty' || ['air', 'cave_air'].includes(b.name));
    },
  },
  craft: {
    description: 'Craft an item from what it carries, at a crafting table if the recipe needs one.',
    args: { item: 'string', count: 'number?' },
    timeout_s: 120, retry_when: ['inventory'],
    needs: (bot, a) => {
      if (!item(a.item) || !mc.getItemCraftingRecipes(a.item)?.length) return [`a recipe for ${a.item}`];
      const id = mc.getItemId(a.item);
      if (bot.recipesFor(id, null, 1, null).length) return [];
      if (!bot.recipesFor(id, null, 1, true).length) return [`ingredients for ${a.item}`];
      return has(bot, 'crafting_table') || near(bot, 'crafting_table', 16) ? [] : ['a crafting_table, carried or nearby'];
    },
    run: (bot, a) => skills.craftRecipe(bot, a.item, a.count ?? 1),
    done: (bot, a, before) => (inv(bot)[a.item] ?? 0) > (before[a.item] ?? 0),
  },
  smelt: {
    description: 'Smelt or cook an item it carries in a furnace, with fuel it carries.',
    args: { item: 'string', count: 'number?' },
    timeout_s: 600, retry_when: ['inventory'],
    needs: (bot, a) => {
      const miss = [];
      if (!mc.isSmeltable(a.item)) miss.push(`${a.item} that can be smelted`);
      if (!has(bot, a.item, a.count ?? 1)) miss.push(`${a.count ?? 1} ${a.item}`);
      if (!mc.getSmeltingFuel(bot)) miss.push('fuel');
      if (!has(bot, 'furnace') && !near(bot, 'furnace', 16)) miss.push('a furnace, carried or nearby');
      return miss;
    },
    run: (bot, a) => skills.smeltItem(bot, a.item, a.count ?? 1, near(bot, 'furnace', 16)),
    done: (bot, a, before) => (inv(bot)[a.item] ?? 0) <= (before[a.item] ?? 0) - (a.count ?? 1),
  },
  place: {
    description: 'Place a block it carries at a spot.',
    args: { block: 'string', x: 'number', y: 'number', z: 'number' },
    timeout_s: 120, retry_when: ['inventory'],
    needs: (bot, a) => {
      const miss = [];
      if (!has(bot, a.block)) miss.push(`a ${a.block} in its inventory`);
      const at = bot.blockAt(new Vec3(a.x, a.y, a.z));
      if (at && !['air', 'cave_air', 'water', 'lava'].includes(at.name) && at.boundingBox !== 'empty') miss.push(`free space at ${a.x} ${a.y} ${a.z} (there is ${at.name})`);
      return miss;
    },
    run: (bot, a) => skills.placeBlock(bot, a.block, a.x, a.y, a.z, 'bottom', true),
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
    run: (bot, a) => {
      const name = a.food ?? Object.keys(inv(bot)).filter((n) => bot.registry.foodsByName[n]).sort((x, y) => bot.registry.foodsByName[y].foodPoints - bot.registry.foodsByName[x].foodPoints)[0];
      a._ate = name;
      return skills.consume(bot, name);
    },
    done: (bot, a, before) => (inv(bot)[a._ate] ?? 0) < (before[a._ate] ?? 0),
  },
  sleep: {
    description: 'Sleep in a bed it has seen, until morning. Only at night or in a thunderstorm.',
    args: {},
    timeout_s: 720, retry_when: ['sight', 'time'],
    needs: (bot) => {
      const miss = [];
      if (!isNight(bot)) miss.push('night or a thunderstorm');
      if (!near(bot, '*_bed', 32)) miss.push('a bed it has seen nearby');
      return miss;
    },
    run: async (bot, a) => {
      const bed = near(bot, '*_bed', 32);
      a._bed = bed ? { x: bed.position.x, y: bed.position.y, z: bed.position.z } : null;
      a._slept = false;
      const onSleep = () => { a._slept = true; };
      bot.on('sleep', onSleep);
      try { await skills.goToBed(bot, bed); } finally { bot.off('sleep', onSleep); }
      return { bed: a._bed };
    },
    done: (bot, a) => a._slept && !bot.isSleeping,
  },
  store: {
    description: 'Put items it carries into a chest it has seen. count -1 means all.',
    args: { item: 'string', count: 'number?' },
    timeout_s: 120, retry_when: ['inventory'],
    needs: (bot, a) => {
      const miss = [];
      if (!has(bot, a.item)) miss.push(`${a.item} in its inventory`);
      if (!near(bot, ['chest', 'barrel'], 16)) miss.push('a chest it has seen nearby');
      return miss;
    },
    run: (bot, a) => skills.putInChest(bot, a.item, a.count ?? -1, near(bot, ['chest', 'barrel'], 16)),
    done: (bot, a, before) => (inv(bot)[a.item] ?? 0) < (before[a.item] ?? 0),
  },
  take: {
    description: 'Take items out of a chest it has seen.',
    args: { item: 'string', count: 'number?' },
    timeout_s: 120, retry_when: ['sight'],
    needs: (bot) => (near(bot, ['chest', 'barrel'], 16) ? [] : ['a chest it has seen nearby']),
    run: (bot, a) => skills.takeFromChest(bot, a.item, a.count ?? -1, near(bot, ['chest', 'barrel'], 16)),
    done: (bot, a, before) => (inv(bot)[a.item] ?? 0) > (before[a.item] ?? 0),
  },
  defend: {
    description: 'Fight the hostile creatures it can see close by until none are left.',
    args: {},
    timeout_s: 120, retry_when: ['creatures'],
    needs: (bot) => (hostilesSeen(bot, 9).length ? [] : ['a hostile creature it can see within 9 blocks']),
    run: (bot) => skills.defendSelf(bot, 9),
    done: (bot) => hostilesSeen(bot, 9).length === 0,
  },
  flee: {
    description: 'Run away from the hostile creatures it can see.',
    args: { distance: 'number?' },
    timeout_s: 60, retry_when: ['creatures'],
    needs: (bot) => (hostilesSeen(bot, 24).length ? [] : ['a hostile creature it can see']),
    run: (bot, a) => skills.avoidEnemies(bot, a.distance ?? 16, 45),
    done: (bot) => hostilesSeen(bot, 12).length === 0,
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
