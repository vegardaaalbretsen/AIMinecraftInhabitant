// Looking after animals (prompt 02a): name, leash, tie, bring into a pen, unleash, feed, breed, shear and dye them.
// Each follows the skill contract in skills.js. An animal is picked by kind, and by its name tag if it has one,
// among the animals it can see. Nothing here decides which animal matters; the Planner does that.
import * as skills from '../src/agent/library/skills.js';
import Vec3 from 'vec3';
import { inv, has, dist } from './helpers.js';
import { canSeeEntity } from './perceive.js';
import { goUpTo } from './search.js';
import { entityMeta, customNameOf, itemName } from './things.js';

const SEE = 32; // as far as it perceives creatures: what it is told of it can also act on
const REACH = 3;
const COLORS = ['white', 'orange', 'magenta', 'light_blue', 'yellow', 'lime', 'pink', 'gray', 'light_gray', 'cyan', 'purple', 'blue', 'brown', 'green', 'red', 'black'];
/** What each animal eats from a player's hand, to be fed or bred. Game knowledge, the same for every player. */
export const FOODS = {
  sheep: ['wheat'], cow: ['wheat'], mooshroom: ['wheat'], goat: ['wheat'],
  pig: ['carrot', 'potato', 'beetroot'], rabbit: ['carrot', 'golden_carrot', 'dandelion'],
  chicken: ['wheat_seeds', 'melon_seeds', 'pumpkin_seeds', 'beetroot_seeds', 'torchflower_seeds', 'pitcher_pod'],
  horse: ['golden_carrot', 'golden_apple'], donkey: ['golden_carrot', 'golden_apple'], llama: ['hay_block'],
  wolf: ['beef', 'cooked_beef', 'porkchop', 'cooked_porkchop', 'chicken', 'cooked_chicken', 'mutton', 'cooked_mutton'],
  cat: ['cod', 'salmon'], fox: ['sweet_berries', 'glow_berries'], turtle: ['seagrass'], bee: ['dandelion', 'poppy'],
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Keeps track of leashes. Mineflayer reads the leash packet as if the animal rode the holder, so it is read here. */
export function installLeashes(bot) {
  const holder = new Map(); // animal id -> id of what holds its lead
  // 1.21.11 sends holder 0 when a lead comes off (older versions sent -1)
  bot._client.on('attach_entity', (p) => { if (p.vehicleId <= 0) holder.delete(p.entityId); else holder.set(p.entityId, p.vehicleId); });
  bot.on('entityGone', (e) => { holder.delete(e.id); for (const [k, v] of holder) if (v === e.id) holder.delete(k); });
  bot.inhabitant = { ...(bot.inhabitant ?? {}), leashHolder: (e) => holder.get(e.id) ?? null };
}
const holderOf = (bot, e) => bot.inhabitant?.leashHolder?.(e) ?? null;
const heldByMe = (bot, e) => holderOf(bot, e) === bot.entity.id;

/** The animals of a kind it can see, nearest first; with `called`, only the one with that name tag. */
export function seenAnimals(bot, kind, called = null) {
  const head = bot.entity.position.offset(0, bot.entity.eyeHeight ?? 1.62, 0);
  return Object.values(bot.entities)
    .filter((e) => e.name === kind && e.position && dist(bot, e.position) <= SEE && canSeeEntity(bot, head, e))
    .filter((e) => !called || customNameOf(bot, e) === called)
    .sort((a, b) => dist(bot, a.position) - dist(bot, b.position));
}
const target = (bot, a) => seenAnimals(bot, a.animal, a.called ?? null)[0] ?? null;
const who = (a) => `a ${a.animal}${a.called ? ` called "${a.called}"` : ''} it can see`;
/** What it would hunt: a grown one before a young one, never a player, and one with a name only when named. */
const prey = (bot, a) => {
  if (a.animal === 'player') return null;
  const all = seenAnimals(bot, a.animal, a.called ?? null).filter((e) => a.called || !customNameOf(bot, e));
  return all.find((e) => !isBaby(bot, e)) ?? all[0] ?? null;
};
/** Which creatures it does see: said with a refusal, or the same one is asked for again. */
export function creaturesInSight(bot) {
  const head = bot.entity.position.offset(0, bot.entity.eyeHeight ?? 1.62, 0); const n = {};
  for (const e of Object.values(bot.entities)) if (e !== bot.entity && e.position && ['mob', 'animal', 'hostile', 'passive', 'water_creature', 'ambient'].includes(e.type) && dist(bot, e.position) <= SEE && canSeeEntity(bot, head, e)) n[e.name] = (n[e.name] ?? 0) + 1;
  const l = Object.entries(n).map(([k, c]) => `${c} ${k}`); return l.length ? ` (in sight are ${l.join(', ')})` : ' (no creature at all is in sight; `search` looks for one further off)';
}
/** Where a search saw one a moment ago, though a hill hides it now: whoever saw it goes there. */
const spotted = (bot, a) => { const s = !a.called && a.animal !== 'player' && bot.inhabitant?.spotted?.get(a.animal); return s && Date.now() - s.at < 120_000 && Math.hypot(s.x - bot.entity.position.x, s.z - bot.entity.position.z) <= 80 ? s : null; };
const isBaby = (bot, e) => !!entityMeta(bot, e, 'baby');
const woolOf = (bot, e) => { const w = Number(entityMeta(bot, e, 'wool') ?? 0); return { color: COLORS[w & 0x0f], sheared: !!(w & 0x10) }; };
const firstItem = (bot, test) => bot.inventory.items().find(test) ?? null;
const foodFor = (bot, kind, food) => (food ? (has(bot, food) ? food : null) : (FOODS[kind] ?? []).find((f) => has(bot, f)) ?? null);

/** Walks within reach of an animal and uses the held item on it. */
async function useOn(bot, e, item) {
  if (dist(bot, e.position) > REACH) await skills.goToPosition(bot, Math.floor(e.position.x), Math.floor(e.position.y), Math.floor(e.position.z), 2);
  if (bot.interrupt_code) return false;
  if (!bot.entities[e.id]) throw new Error(`The ${e.name} is gone.`);
  if (item) await bot.equip(item, 'hand');
  await bot.lookAt(e.position.offset(0, (e.height ?? 1) * 0.6, 0), true);
  await bot.activateEntity(e);
  await wait(500);
  return true;
}

const animalArgs = { animal: 'string', called: 'string?' };

export const ANIMALS = {
  name_animal: {
    description: 'Put a name tag on an animal it can see. The tag must already carry the name, from an anvil (rename a name_tag first).',
    args: { ...animalArgs, name: 'string' },
    timeout_s: 60, retry_when: ['inventory', 'creatures'],
    needs: (bot, a) => {
      const miss = [];
      if (!firstItem(bot, (i) => i.name === 'name_tag' && itemName(i) === a.name.trim())) miss.push(`a name_tag that says "${a.name}" (rename a name_tag at an anvil)`);
      if (!target(bot, a)) miss.push(who(a));
      return miss;
    },
    run: async (bot, a) => {
      const e = target(bot, a);
      await useOn(bot, e, firstItem(bot, (i) => i.name === 'name_tag' && itemName(i) === a.name.trim()));
      return { animal: e.id };
    },
    done: (bot, a) => seenAnimals(bot, a.animal, a.name.trim()).length > 0,
  },

  leash: {
    description: 'Put a lead on an animal it can see, so it follows.',
    args: animalArgs,
    timeout_s: 60, retry_when: ['inventory', 'creatures'],
    needs: (bot, a) => [...(has(bot, 'lead') ? [] : ['a lead in its inventory']), ...(target(bot, a) ? [] : [who(a)])],
    run: async (bot, a) => { const e = target(bot, a); a._id = e.id; await useOn(bot, e, firstItem(bot, (i) => i.name === 'lead')); },
    done: (bot, a) => !!a._id && !!bot.entities[a._id] && heldByMe(bot, bot.entities[a._id]),
  },

  tie: {
    description: 'Tie the animals it leads to the fence post at x y z.',
    args: { x: 'number', y: 'number', z: 'number' },
    timeout_s: 60, retry_when: ['creatures'],
    needs: (bot, a) => {
      const miss = [];
      const b = bot.blockAt(new Vec3(a.x, a.y, a.z));
      if (!b || !/_fence$/.test(b.name)) miss.push(`a fence at ${a.x} ${a.y} ${a.z}`);
      else if (!bot.inhabitant?.known?.(b)) miss.push(`to have seen the fence at ${a.x} ${a.y} ${a.z}`);
      if (!Object.values(bot.entities).some((e) => heldByMe(bot, e))) miss.push('an animal on its lead');
      return miss;
    },
    run: async (bot, a) => {
      a._ids = Object.values(bot.entities).filter((e) => heldByMe(bot, e)).map((e) => e.id);
      const fence = bot.blockAt(new Vec3(a.x, a.y, a.z));
      if (dist(bot, fence.position) > REACH) await skills.goToPosition(bot, a.x, a.y, a.z, 2);
      if (bot.interrupt_code) return;
      await bot.lookAt(fence.position.offset(0.5, 0.5, 0.5), true);
      await bot.activateBlock(fence);
      await wait(600);
    },
    done: (bot, a) => (a._ids ?? []).length > 0 && a._ids.every((id) => {
      const e = bot.entities[id]; const h = e && holderOf(bot, e);
      return h != null && bot.entities[h]?.name === 'leash_knot';
    }),
  },

  unleash: {
    description: 'Take the lead off an animal it leads or that is tied up. The lead comes back.',
    args: animalArgs,
    timeout_s: 60, retry_when: ['creatures'],
    needs: (bot, a) => (seenAnimals(bot, a.animal, a.called).some((e) => holderOf(bot, e) != null) ? [] : [`${who(a)} on a lead`]),
    run: async (bot, a) => {
      const e = seenAnimals(bot, a.animal, a.called).find((x) => holderOf(bot, x) != null);
      a._id = e.id;
      if (heldByMe(bot, e)) await useOn(bot, e, null);
      else { const knot = bot.entities[holderOf(bot, e)]; if (knot) { await useOn(bot, knot, null); } }
      await wait(400);
      await skills.pickupNearbyItems(bot);
    },
    done: (bot, a) => !!a._id && (!bot.entities[a._id] || holderOf(bot, bot.entities[a._id]) == null),
  },

  bring: {
    description: 'Lead an animal it can see to x y z (a pen, a field) and let it go there. Needs a lead, or the animal already on its lead.',
    args: { ...animalArgs, x: 'number', y: 'number', z: 'number' },
    timeout_s: 300, retry_when: ['inventory', 'creatures'],
    needs: (bot, a) => {
      const e = target(bot, a);
      if (!e) return [who(a)];
      return heldByMe(bot, e) || has(bot, 'lead') ? [] : ['a lead in its inventory'];
    },
    run: async (bot, a) => {
      const e = target(bot, a);
      a._id = e.id;
      if (!heldByMe(bot, e)) { await useOn(bot, e, firstItem(bot, (i) => i.name === 'lead')); await wait(300); }
      if (bot.interrupt_code) return;
      if (!heldByMe(bot, e)) throw new Error(`The lead did not hold the ${e.name}.`);
      const goal = new Vec3(a.x, a.y, a.z);
      const animalGap = () => (bot.entities[e.id] ? bot.entities[e.id].position.distanceTo(goal) : Infinity);
      await skills.goToPosition(bot, a.x, a.y, a.z, 1);
      // The animal trails a few blocks behind on its lead. Walk on past the spot, away from it, so the lead pulls it
      // onto the spot, as a player does; then wait for it to arrive before letting go.
      for (let tries = 0; tries < 3 && !bot.interrupt_code && animalGap() > 2.5 && bot.entities[e.id]; tries++) {
        const from = bot.entities[e.id].position;
        const dir = goal.minus(from); dir.y = 0;
        const len = Math.hypot(dir.x, dir.z) || 1;
        const past = goal.offset((dir.x / len) * 4, 0, (dir.z / len) * 4);
        await skills.goToPosition(bot, Math.floor(past.x), a.y, Math.floor(past.z), 1);
        for (let i = 0; i < 16 && !bot.interrupt_code && animalGap() > 2.5; i++) await wait(250);
      }
      if (bot.interrupt_code || !bot.entities[e.id]) return;
      await bot.activateEntity(bot.entities[e.id]); // let go: the lead drops
      await wait(400);
      await skills.pickupNearbyItems(bot);
    },
    done: (bot, a) => {
      const e = a._id && bot.entities[a._id];
      return !!e && holderOf(bot, e) == null && e.position.distanceTo(new Vec3(a.x, a.y, a.z)) <= 4;
    },
  },

  feed: {
    description: 'Feed an animal it can see from its hand. Without food named, food that animal eats.',
    args: { ...animalArgs, food: 'string?' },
    timeout_s: 60, retry_when: ['inventory', 'creatures'],
    needs: (bot, a) => {
      const miss = [];
      if (!foodFor(bot, a.animal, a.food)) miss.push(a.food ? `${a.food} in its inventory` : `food a ${a.animal} eats (${(FOODS[a.animal] ?? ['?']).join(' or ')})`);
      if (!target(bot, a)) miss.push(who(a));
      return miss;
    },
    run: async (bot, a) => { const f = foodFor(bot, a.animal, a.food); a._food = f; await useOn(bot, target(bot, a), firstItem(bot, (i) => i.name === f)); },
    done: (bot, a, before) => !!a._food && (inv(bot)[a._food] ?? 0) < (before[a._food] ?? 0),
  },

  breed: {
    description: 'Feed two grown animals of one kind that it can see, so they make a young one.',
    args: { animal: 'string', food: 'string?' },
    timeout_s: 60, retry_when: ['inventory', 'creatures'],
    needs: (bot, a) => {
      const miss = [];
      const f = foodFor(bot, a.animal, a.food);
      if (!f || !has(bot, f, 2)) miss.push(`2 of a food a ${a.animal} eats (${(a.food ? [a.food] : FOODS[a.animal] ?? ['?']).join(' or ')})`);
      if (seenAnimals(bot, a.animal).filter((e) => !isBaby(bot, e)).length < 2) miss.push(`two grown ${a.animal}s it can see`);
      return miss;
    },
    run: async (bot, a) => {
      const f = foodFor(bot, a.animal, a.food);
      a._babies = new Set(seenAnimals(bot, a.animal).filter((e) => isBaby(bot, e)).map((e) => e.id));
      const pair = seenAnimals(bot, a.animal).filter((e) => !isBaby(bot, e)).slice(0, 2);
      for (const e of pair) { if (bot.interrupt_code) return; await useOn(bot, e, firstItem(bot, (i) => i.name === f)); }
      // the pair walk together and a young one appears a few seconds later
      for (let i = 0; i < 40 && !bot.interrupt_code; i++) {
        if (seenAnimals(bot, a.animal).some((e) => isBaby(bot, e) && !a._babies.has(e.id))) break;
        await wait(250);
      }
    },
    done: (bot, a) => !!a._babies && seenAnimals(bot, a.animal).some((e) => isBaby(bot, e) && !a._babies.has(e.id)),
  },

  hunt: {
    description: 'Kill an animal it can see, or that a search saw a moment ago, and pick up what it drops (meat, and what else that kind carries). count is how many of that kind, one after another (1 if left out, at most 12): a herd is seldom found twice. With a name tag on it, only when it is asked for by that name.',
    args: { ...animalArgs, count: 'number?' },
    timeout_s: 300, retry_when: ['sight', 'creatures'],
    needs: (bot, a) => (prey(bot, a) || spotted(bot, a) ? [] : [`${who(a)}${a.called ? '' : ', without a name tag'}${creaturesInSight(bot)}`]),
    run: async (bot, a) => {
      a._killed = false; const s = prey(bot, a) ? null : spotted(bot, a);
      if (s) { await goUpTo(bot, a.animal, s, 6); bot.inhabitant.spotted.delete(a.animal); }
      const e = prey(bot, a);
      if (!e) { const told = `no ${a.animal} is in sight at ${s?.x} ${s?.y} ${s?.z}, where one was seen: it has walked on`; skills.log(bot, told); return { animal: a.animal, killed: false, told }; }
      const want = Math.min(12, Math.max(1, Math.round(a.count ?? 1))); const until = Date.now() + 240_000; let n = 0;
      for (let next = e; next && n < want && !bot.interrupt_code && Date.now() < until; next = prey(bot, a)) {
        let fell = false; const dead = (x) => { if (x?.id === next.id) fell = true; }; bot.on('entityDead', dead);
        try { await skills.attackEntity(bot, next, true); await wait(400); } finally { bot.off('entityDead', dead); }
        if (!fell) break; n++; a._killed = true; if (!bot.interrupt_code) await skills.pickupNearbyItems(bot);
      }
      const left = seenAnimals(bot, a.animal).length; // what a hunter sees when he looks up again
      return { animal: a.animal, killed: a._killed, ...(want > 1 ? { count: n } : {}), ...(a._killed ? { left_in_sight: left, told: left > 2 ? `${left} more of them are in sight` : `${left || 'none'} of them ${left === 1 ? 'is' : 'are'} left in sight. They do not come back by themselves: only two that are left alive and fed make more${a.animal === 'sheep' ? ', and shears take 1 to 3 wool from a living one, again each time it has eaten grass' : ''}` } : {}) };
    },
    done: (_bot, a) => a._killed === true,
  },

  shear: {
    description: 'Shear a sheep it can see for its wool. Needs shears.',
    args: { called: 'string?' },
    timeout_s: 60, retry_when: ['inventory', 'creatures'],
    needs: (bot, a) => {
      const miss = [];
      if (!has(bot, 'shears')) miss.push('shears in its inventory');
      if (!seenAnimals(bot, 'sheep', a.called).some((e) => !woolOf(bot, e).sheared && !isBaby(bot, e))) miss.push(`a sheep with wool${a.called ? ` called "${a.called}"` : ''} it can see`);
      return miss;
    },
    run: async (bot, a) => {
      const e = seenAnimals(bot, 'sheep', a.called).find((x) => !woolOf(bot, x).sheared && !isBaby(bot, x));
      await useOn(bot, e, firstItem(bot, (i) => i.name === 'shears'));
      await wait(300);
      await skills.pickupNearbyItems(bot);
    },
    done: (bot, a, before) => Object.keys(inv(bot)).some((k) => k.endsWith('_wool') && (inv(bot)[k] ?? 0) > (before[k] ?? 0)),
  },

  dye_animal: {
    description: 'Dye a sheep it can see with a dye it carries.',
    args: { dye: 'string', called: 'string?' },
    timeout_s: 60, retry_when: ['inventory', 'creatures'],
    needs: (bot, a) => {
      const miss = [];
      if (!/_dye$/.test(a.dye) || !COLORS.includes(a.dye.replace(/_dye$/, ''))) miss.push(`a dye called ${a.dye}`);
      else if (!has(bot, a.dye)) miss.push(`${a.dye} in its inventory`);
      if (!seenAnimals(bot, 'sheep', a.called).some((e) => woolOf(bot, e).color !== a.dye.replace(/_dye$/, ''))) miss.push(`a sheep it can see that is not already ${a.dye.replace(/_dye$/, '')}`);
      return miss;
    },
    run: async (bot, a) => {
      const color = a.dye.replace(/_dye$/, '');
      const e = seenAnimals(bot, 'sheep', a.called).find((x) => woolOf(bot, x).color !== color);
      a._id = e.id;
      await useOn(bot, e, firstItem(bot, (i) => i.name === a.dye));
    },
    done: (bot, a) => !!a._id && !!bot.entities[a._id] && woolOf(bot, bot.entities[a._id]).color === a.dye.replace(/_dye$/, ''),
  },
};
