// Prospecting: looking for what the ground holds, the way a player does it.
//
// It walks into a cave it can see and goes on from chamber to chamber. Where there is no cave, it digs stairs down
// and then a tunnel with side branches. It leaves a torch every few blocks, remembers the way, and turns back in
// time. It stops when it sees ore it had not seen before, and says so. What to do about the ore is not decided here.
//
// Fair play: it chooses where to go only from looks out of its own eyes (rays that stop at the first solid block),
// never from the blocks behind a wall. Its tunnel runs in the direction it was given, whatever lies beside it.
import * as skills from '../src/agent/library/skills.js';
import Vec3 from 'vec3';
import { inv } from './helpers.js';
import { canSeeBlockSide } from './known.js';
import { keepDry } from './dry.js';

const AIR = new Set(['air', 'cave_air', 'void_air']);
const ROCK = /stone|deepslate|tuff|granite|diorite|andesite|calcite|gravel|clay|dirt|_ore$|obsidian|magma|amethyst|netherrack|basalt|blackstone|sculk/;
/** What a hill is made of: rock, and the soil on top of it. Not trees, snow layers, or anything built. */
export const GROUND = /^(stone|deepslate|tuff|granite|diorite|andesite|calcite|gravel|clay|dirt|coarse_dirt|rooted_dirt|podzol|mycelium|grass_block|mud|sand|red_sand|sandstone|red_sandstone|terracotta|\w+_terracotta|snow_block|netherrack|basalt|blackstone|\w+_ore)$/;
export const PLUG = ['cobblestone', 'cobbled_deepslate', 'dirt', 'stone', 'andesite', 'diorite', 'granite', 'tuff', 'netherrack'];
export const DIRS = { north: [0, -1], south: [0, 1], west: [-1, 0], east: [1, 0] };
const TORCH_EVERY = 8;
const LOOK = 40; // blocks

/**
 * At what heights the ground holds each ore: what an experienced player knows. Read from the world generation data of
 * Minecraft 1.21.11 (worldgen/placed_feature). All of them, in alphabetical order: none is better than another here.
 */
export const ORE_HEIGHTS = 'Heights (y) where ore lies in the overworld, which goes down to -64: '
  + 'coal 0 and up, most around 96; copper -16 to 112, most around 48; diamond below 16, more the deeper; emerald above -16, only in mountains, more the higher; '
  + 'gold -64 to 32, most around -16; iron -64 to 72, most around 16, and above 80 in mountains, most around 232; lapis -64 to 64, most around 0; redstone below 15, more the deeper. '
  + 'In the nether: ancient debris 8 to 119, most around 16; gold and quartz 10 to 117, the same all the way.';

const isOre = (b) => !!b && (/_ore$/.test(b.name) || b.name === 'ancient_debris');
export const nameAt = (bot, p) => bot.blockAt(p, false)?.name ?? null;
export const solid = (bot, p) => bot.blockAt(p, false)?.boundingBox === 'block';
const open = (bot, p) => { const b = bot.blockAt(p, false); return !!b && b.boundingBox === 'empty' && !/water|lava|fire/.test(b.name); };
export const spot = (bot) => bot.entity.position.offset(0, 0.01, 0).floored();
const key = (p) => `${p.x},${p.y},${p.z}`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Ore it knows of within reach of its sight, as "x,y,z" -> name. */
export function oreKnown(bot) {
  const out = new Map();
  for (const p of bot.findBlocks({ matching: isOre, maxDistance: 24, count: 200 })) out.set(key(p), nameAt(bot, p));
  return out;
}

/** Why it should turn back now, or null. */
export function turnBackReason(s) {
  if (s.health <= (s.least ?? 9)) return 'hurt';
  if (s.food <= 6 && !s.carriesFood) return 'hungry, with nothing to eat';
  if (s.emptySlots <= 1) return 'its pockets are full';
  if (s.pickaxes === 0) return 'no pickaxe left';
  if (s.msLeft <= 0) return 'it has been at it long enough';
  return null;
}

/** Places it could stand, found by looking around: where a look ends, step back to the last open spot over solid ground. */
export function lookForGround(bot, rays = 260) {
  const head = bot.entity.position.offset(0, bot.entity.eyeHeight ?? 1.62, 0);
  const found = new Map();
  for (let i = 0; i < rays; i++) {
    const y = 1 - (2 * (i + 0.5)) / rays; const r = Math.sqrt(1 - y * y); const a = i * 2.39996; // spread evenly over all directions
    const dir = new Vec3(Math.cos(a) * r, y, Math.sin(a) * r);
    let last = null; let blocked = false;
    for (let d = 1; d <= LOOK && !blocked; d += 0.5) {
      const p = head.plus(dir.scaled(d)).floored();
      const b = bot.blockAt(p, false);
      if (!b || /water|lava/.test(b.name) || (b.boundingBox !== 'empty' && !/glass/.test(b.name))) { blocked = true; break; }
      last = p;
    }
    if (!last || !blocked) continue;
    for (let dy = 0; dy < 3; dy++) {
      const p = last.offset(0, -dy, 0);
      if (!open(bot, p)) break;
      if (solid(bot, p.offset(0, -1, 0)) && open(bot, p.offset(0, 1, 0))) { found.set(key(p), p); break; }
    }
  }
  return [...found.values()];
}

/** Whether a spot lies inside the ground: rock overhead within a dozen blocks. */
export function underRock(bot, p) {
  for (let dy = 2; dy <= 12; dy++) {
    const b = bot.blockAt(p.offset(0, dy, 0), false);
    if (b?.boundingBox === 'block') return ROCK.test(b.name) && !/leaves|log|planks/.test(b.name);
  }
  return false;
}

/** Whether a spot is well inside the ground: at least four blocks of rock or soil overhead. Only there is it worth tunnelling. */
export function buried(bot, p) {
  if (!underRock(bot, p)) return false;
  let cover = 0;
  for (let dy = 2; dy <= 12; dy++) if (GROUND.test(nameAt(bot, p.offset(0, dy, 0)) ?? '') || ROCK.test(nameAt(bot, p.offset(0, dy, 0)) ?? '')) cover++;
  return cover >= 4;
}

/** Ground to start digging from: no open water or lava within a few blocks, which would run into the stairs. */
export function dryGround(bot, p) {
  if (!onGround(bot, p)) return false;
  for (let dx = -4; dx <= 4; dx++) for (let dz = -4; dz <= 4; dz++) for (let dy = -2; dy <= 0; dy++) {
    if (/water|lava/.test(nameAt(bot, p.offset(dx, dy, dz)) ?? '') && AIR.has(nameAt(bot, p.offset(dx, dy + 1, dz)))) return false;
  }
  return true;
}

// Where it has dug its own stairs and tunnels, as long as this program runs. They are no caves to discover.
const DUG = new Set();
const dugKey = (bot, x, y, z) => `${bot.username}|${bot.game?.dimension}|${x},${y},${z}`;
export function rememberDug(bot, p) { DUG.add(dugKey(bot, p.x, p.y, p.z)); }
/** Whether a spot lies in, or within r blocks of, something it dug itself. */
export function ownDigging(bot, p, r = 2) {
  for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) for (let dz = -r; dz <= r; dz++) if (DUG.has(dugKey(bot, p.x + dx, p.y + dy, p.z + dz))) return true;
  return false;
}

/** Trouble that is a reason to walk back out. Anything else ends the trip where it stands, and the next one goes on from there. */
export const mustGoBack = (why) => ['hurt', 'hungry, with nothing to eat', 'its pockets are full', 'no pickaxe left'].includes(why);

export async function torch(bot, trip) {
  const p = spot(bot);
  if (trip.torches.some((t) => t.distanceTo(p) < TORCH_EVERY) || !inv(bot).torch) return;
  if (!underRock(bot, p)) return;
  if (bot.findBlocks({ matching: (b) => /torch$/.test(b?.name ?? ''), maxDistance: TORCH_EVERY - 1, count: 1 }).length) return; // lit already, on an earlier trip
  if (await skills.placeTorchHere(bot)) { trip.torches.push(p); trip.lit++; }
}

/** Breaks the block at p, and whatever falls into its place. False when it could not. */
export async function clear(bot, p) {
  if (SOMEBODYS.test(bot.blockAt(p, false)?.name ?? '')) return false; // put there by somebody: a tunnel goes round it (seen: a quarry took a chest away with all that lay in it)
  for (let i = 0; i < 8 && !bot.interrupt_code; i++) {
    const b = bot.blockAt(p, false);
    if (!b || AIR.has(b.name) || b.boundingBox === 'empty') return !!b && !/water|lava/.test(b.name);
    if (b.hardness == null || b.hardness < 0) return false;
    if (!(await skills.breakBlockAt(bot, p.x, p.y, p.z))) return false;
    await wait(150);
  }
  return open(bot, p);
}

/** What only stands where somebody has put it, to be used. */
export const SOMEBODYS = /(^|_)(chest|barrel|furnace|smoker|crafting_table|bed|door|trapdoor|fence_gate|campfire|anvil|smithing_table|cartography_table|enchanting_table|shulker_box|composter|loom|lectern|stonecutter|grindstone|cauldron|bookshelf|brewing_stand)$/;

/** Closes openings to water or lava it can see next to a spot it just opened. False when it cannot. */
export async function plugLeaks(bot, cells) {
  for (const c of cells) for (const [dx, dy, dz] of [[0, 0, 0], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
    const p = c.offset(dx, dy, dz);
    const b = bot.blockAt(p, false);
    if (!b || !/water|lava/.test(b.name) || !canSeeBlockSide(bot, b)) continue;
    if (!buried(bot, c)) return 'open'; // a lake or the sea, not a leak: never build out into it
    const plug = PLUG.find((n) => inv(bot)[n]);
    if (!plug || !(await skills.placeBlock(bot, plug, p.x, p.y, p.z, 'side', true))) return false;
  }
  return true;
}

/** Whether it stands on the ground itself, with ground below that too: not on a tree, a roof or a ledge. */
export function onGround(bot, p = spot(bot)) {
  return [1, 2, 3].every((dy) => GROUND.test(nameAt(bot, p.offset(0, -dy, 0)) ?? ''));
}

/** Gets down to ground it can see, to start digging there. */
export async function toGround(bot) {
  for (let tries = 0; tries < 4 && !bot.interrupt_code; tries++) {
    if (dryGround(bot, spot(bot))) return true;
    const me = spot(bot);
    const spots = lookForGround(bot, 600).filter((p) => dryGround(bot, p) && p.distanceTo(me) > 1).sort((x, y) => x.distanceTo(me) - y.distanceTo(me));
    let went = false;
    for (const p of spots.slice(0, 3)) if ((went = await skills.goToPosition(bot, p.x, p.y, p.z, 1)) || bot.interrupt_code) break;
    // High in a tree the leaves hide the ground: climb down the way a player does, breaking a way out.
    if (!went && !(await skills.goToSurface(bot))) break;
  }
  return dryGround(bot, spot(bot));
}

/** One step of tunnel in direction d; dy is -1 for a stair down, 0 for level, 1 for a stair up. Returns false when it has to stop, 'open' when the ground ends in open air. */
export async function step(bot, d, dy) {
  const me = spot(bot);
  const feet = me.offset(d[0], dy, d[1]);
  const cells = dy < 0 ? [feet.offset(0, 2, 0), feet.offset(0, 1, 0), feet] : dy > 0 ? [me.offset(0, 2, 0), feet.offset(0, 1, 0), feet] : [feet.offset(0, 1, 0), feet];
  for (const c of cells) if (!(await clear(bot, c)) || bot.interrupt_code) return false;
  const dry = await plugLeaks(bot, cells);
  if (dry !== true) return dry;
  if (!solid(bot, feet.offset(0, -1, 0))) { // a hole ahead: bridge it, or stop at the edge
    // Only inside the ground. Out in the open, a missing floor means a slope or a cliff, not a hole in a tunnel.
    if (!underRock(bot, me) || !underRock(bot, feet)) return 'open';
    const plug = PLUG.find((n) => inv(bot)[n]);
    if (!plug || !(await skills.placeBlock(bot, plug, feet.x, feet.y - 1, feet.z, 'side', true))) return false;
  }
  await skills.goToPosition(bot, feet.x + 0.5, feet.y, feet.z + 0.5, 0.5);
  return spot(bot).distanceTo(feet) < 1.5;
}

async function prospect(bot, a) {
  const start = Date.now();
  const limit = Math.min(9, Math.max(1, a.minutes ?? 8)) * 60_000;
  const entrance = spot(bot);
  const before = oreKnown(bot);
  const trip = { torches: [], lit: 0, way: [entrance], steps: 0 };
  const fresh = {};
  a._moved = 0; a._found = 0;
  const foods = () => Object.keys(inv(bot)).some((n) => bot.registry.foodsByName[n]);
  const turnBack = () => turnBackReason({
    health: bot.health, food: bot.food, carriesFood: foods(), emptySlots: bot.inventory.emptySlotCount(),
    pickaxes: Object.keys(inv(bot)).filter((n) => n.endsWith('_pickaxe')).length, msLeft: limit - (Date.now() - start),
  });
  const newOre = () => {
    const inside = underRock(bot, spot(bot)); // ore in a cliff seen from outside is noted, but it is not what the digging was for (seen: ten trips ended after three steps)
    for (const [k, name] of oreKnown(bot)) {
      if (before.has(k)) continue;
      before.set(k, name);
      const [x, y, z] = k.split(',').map(Number);
      (fresh[name] ??= { count: 0, nearest: { x, y, z } }).count++;
      if (inside) a._found++;
    }
    return a._found > 0;
  };
  // A walk can be long. Ore it sees on the way ends the walk there, not only once it has arrived.
  const walking = async (walk) => {
    const look = setInterval(() => { if (newOre() && bot.entity.onGround) bot.pathfinder.setGoal(null); }, 1000);
    try { return await walk(); } finally { clearInterval(look); }
  };
  const arrived = () => { const p = spot(bot); a._moved += p.distanceTo(trip.way.at(-1)); trip.way.push(p); };
  let how = null; let why = null; let gone = false;

  // ---- a cave, if it can see one
  if (a.way !== 'tunnel') {
    const been = [entrance];
    const todo = [];
    let misses = 0;
    while (!bot.interrupt_code && !(why = turnBack())) {
      await torch(bot, trip);
      if (newOre()) break;
      const inside = underRock(bot, spot(bot));
      for (const p of lookForGround(bot)) {
        if (!underRock(bot, p) || ownDigging(bot, p) || been.some((b) => b.distanceTo(p) < 7) || todo.some((b) => b.distanceTo(p) < 5)) continue;
        if (!inside && ROCK.test(nameAt(bot, p.offset(0, -1, 0)) ?? '') === false) continue; // an overhang of trees or grass is no cave
        todo.push(p);
      }
      // the nearest one first, so it does not run back and forth; lower ones a little before higher ones
      const me = spot(bot);
      const cost = (p) => p.distanceTo(me) + (p.y - me.y) * 0.5;
      todo.sort((x, y) => cost(x) - cost(y));
      const next = todo.shift();
      if (!next) { why = how ? 'it saw all of the cave it could reach' : null; break; }
      been.push(next);
      const ok = await walking(() => skills.goToPosition(bot, next.x, next.y, next.z, 2));
      if (a._found) { how = 'cave'; arrived(); break; }
      if (ok) { how = 'cave'; arrived(); misses = 0; } else if (++misses >= 5) { why = how ? 'it could not get further into the cave' : null; break; }
    }
  }

  // ---- no cave: stairs down, then a tunnel with branches
  if (!how && !a._found && !bot.interrupt_code && !why && a.way !== 'cave') {
    // The direction it was given. Else the way it faces, or the next one round that it has not dug already.
    const facing = Math.round(((-bot.entity.yaw * 2) / Math.PI) + 6) % 4;
    const round = [0, 1, 3, 2].map((k) => DIRS[['south', 'west', 'north', 'east'][(facing + k) % 4]]).filter(Boolean);
    const at = spot(bot);
    const d = DIRS[a.direction] ?? round.find((s) => ![-1, 0, 1].some((dy) => ownDigging(bot, at.offset(2 * s[0], dy, 2 * s[1]), 0))) ?? round[0] ?? DIRS.north;
    const target = a.y ?? spot(bot).y;
    const length = Math.min(100, Math.max(4, a.length ?? 32));
    if (!buried(bot, spot(bot)) && !dryGround(bot, spot(bot)) && !(await walking(() => toGround(bot))) && !a._found) return { way: 'none', found: {}, walked: Math.round(a._moved), torches: 0, ended: 'it found no dry ground here to dig into', entrance: { x: entrance.x, y: entrance.y, z: entrance.z }, back_at_entrance: true };
    how = 'tunnel';
    trip.way.push(spot(bot)); rememberDug(bot, spot(bot));
    const dug = () => { arrived(); rememberDug(bot, spot(bot)); };
    let outside = 0;
    // Down to the height asked for, and in any case until it is inside the ground: there is nothing to tunnel for at the surface.
    while (!a._found && (spot(bot).y > target || !buried(bot, spot(bot))) && !bot.interrupt_code && !(why = turnBack())) {
      const went = await step(bot, d, -1);
      if (went === 'open') { // down a slope: walk to the next ground and dig on from there
        const down = ++outside <= 4 && await walking(() => toGround(bot));
        if (a._found) { arrived(); break; }
        if (!down) { why = 'the ground ends in open air here'; break; }
        const ahead = spot(bot).offset(d[0], 0, d[1]);
        if (open(bot, ahead) && !(await skills.goToPosition(bot, ahead.x + 0.5, ahead.y - 1, ahead.z + 0.5, 1))) { why = 'the ground ends in open air here'; break; }
        arrived(); continue;
      }
      if (!went) { why = 'the stairs could not go on'; break; }
      dug(); await torch(bot, trip);
      if (newOre()) break;
    }
    for (let i = 1; i <= length && !why && !a._found && !bot.interrupt_code; i++) {
      if ((why = turnBack())) break;
      if ((await step(bot, d, 0)) !== true) { why = 'the tunnel could not go on'; break; }
      if (!underRock(bot, spot(bot))) { why = 'the tunnel came out into the open'; break; }
      dug(); await torch(bot, trip);
      if (newOre()) break;
      if (i % 4) continue;
      const main = spot(bot);
      for (const s of [[-d[1], d[0]], [d[1], -d[0]]]) { // a short branch to each side, then back
        for (let k = 0; k < 4 && !a._found && !bot.interrupt_code; k++) { if ((await step(bot, s, 0)) !== true || !underRock(bot, spot(bot))) break; dug(); newOre(); }
        newOre(); // also what the last blocks it broke opened, when it could not step further
        if (a._found || bot.interrupt_code) break;
        await skills.goToPosition(bot, main.x + 0.5, main.y, main.z + 0.5, 0.5);
      }
    }
    if (!why && !a._found) why = 'the tunnel is as long as it should be';
  }

  // ---- back along its own way, but only when it is in trouble
  if (!a._found && how && mustGoBack(why) && !bot.interrupt_code) {
    for (const p of trip.way.slice(0, -1).reverse().filter((_, i, all) => i % 6 === 5 || i === all.length - 1)) {
      if (bot.interrupt_code) break;
      gone = await skills.goToPosition(bot, p.x, p.y, p.z, 2);
    }
  }
  return {
    way: how ?? 'none', found: fresh, walked: Math.round(a._moved), torches: trip.lit,
    ended: a._found ? 'it saw ore it had not seen before' : (why ?? (how ? 'stopped' : 'no cave in sight')),
    entrance: { x: entrance.x, y: entrance.y, z: entrance.z }, back_at_entrance: gone,
  };
}

export const PROSPECT_SKILLS = {
  prospect: {
    description: 'Look for what the ground holds: walk into a cave it can see from here, or dig stairs down to height y and a tunnel with side branches from there. Lights the way with torches it carries, stops when it sees ore it had not seen before, and walks back to where it began only when hurt, hungry, out of pickaxes or with full pockets; otherwise it stays where it got to, and calling it again goes on from there. way: cave or tunnel (left out: a cave if there is one, else a tunnel). direction, y, length: for the tunnel. minutes: how long at most (8, never over 9). ' + ORE_HEIGHTS,
    args: { way: 'string?', direction: 'string?', y: 'number?', length: 'number?', minutes: 'number?' },
    timeout_s: 900, retry_when: ['inventory', 'body'],
    needs: (bot, a) => {
      const miss = [];
      if (a.way && !['cave', 'tunnel'].includes(a.way)) miss.push('way to be cave or tunnel');
      if (a.direction && !DIRS[a.direction]) miss.push('direction to be north, south, east or west');
      if (!Object.keys(inv(bot)).some((n) => n.endsWith('_pickaxe'))) miss.push('a pickaxe');
      if (bot.health <= 9) miss.push('more health');
      return miss;
    },
    run: (bot, a) => keepDry(bot, () => prospect(bot, a)),
    done: (_bot, a) => a._found > 0 || a._moved >= 8,
  },
};
