// Getting stone by the hundred. `collect` walks to the nearest bare stone, block by block, over land and through
// caves: 26 blocks in two minutes, and once into lava. This does what a player does who needs a lot: goes down into the
// ground, closes the way in behind it, and cuts a hall three wide and three high, so all that breaks lands in reach.
//
// Fair play: it digs straight on in one direction, whatever lies beside it, and reacts only to what it has opened.
import * as skills from '../src/agent/library/skills.js';
import Vec3 from 'vec3';
import { inv } from './helpers.js';
import { keepDry } from './dry.js';
import { sink } from './inside.js';
import { DIRS, PLUG, spot, solid, nameAt, buried, underRock, dryGround, lookForGround, toGround, step, clear, plugLeaks, torch, rememberDug, ownDigging, turnBackReason } from './prospect.js';

const MINUTES = 12;
const DIGGABLE = /^(stone|deepslate|tuff|granite|diorite|andesite|calcite|gravel|dirt|clay|sandstone|netherrack|basalt|blackstone|\w+_ore)$/;

const ROCK = /^(stone|deepslate|tuff|granite|diorite|andesite|sandstone|netherrack|basalt|blackstone)$/;
/** Well inside rock: four blocks of ground overhead at least, and rock right above where a hall three high ends, so no sand or soil comes down. */
const inRock = (bot, p) => (buried(bot, p) && [2, 3, 4].every((h) => { const n = nameAt(bot, p.offset(0, h, 0)) ?? ''; return ROCK.test(n) || /_ore$/.test(n); })) || (underRock(bot, p) && ownDigging(bot, p, 0) && ROCK.test(nameAt(bot, p.offset(0, 3, 0)) ?? ''));

/** Closes the stair it came down by, two blocks high, so nothing follows it in. */
async function closeBehind(bot, d) {
  const me = spot(bot);
  const back = me.offset(-d[0], 1, -d[1]); // the last stair is one higher than where it stands
  for (const p of [back, back.offset(0, 1, 0)]) {
    const plug = PLUG.find((n) => inv(bot)[n]);
    if (!plug) return false;
    if (!solid(bot, p)) await skills.placeBlock(bot, plug, p.x, p.y, p.z, 'side', true);
  }
  return solid(bot, back) && solid(bot, back.offset(0, 1, 0));
}

/** Firm ground: dry, and no ice near, which is a lake with a lid on it. */
function firm(bot, p) {
  if (!dryGround(bot, p)) return false;
  for (let dx = -4; dx <= 4; dx++) for (let dz = -4; dz <= 4; dz++) for (let dy = -3; dy <= 0; dy++) if (/ice$|water|lava/.test(nameAt(bot, p.offset(dx, dy, dz)) ?? '')) return false;
  return true;
}

/** Walks to firm ground it can see, away from the places where it did not work. */
async function toFirmGround(bot, not) {
  const good = (p) => firm(bot, p) && not.every((n) => n.distanceTo(p) > 7);
  for (let tries = 0; tries < 4 && !bot.interrupt_code; tries++) {
    if (good(spot(bot))) return true;
    const me = spot(bot);
    const next = lookForGround(bot, 600).filter(good).sort((p, q) => p.distanceTo(me) - q.distanceTo(me))[0];
    if (next) { await skills.goToPosition(bot, next.x, next.y, next.z, 1); continue; }
    if (!(await toGround(bot)) || tries > 1) { // nothing firm in sight: on a way, and look again
      const far = lookForGround(bot, 600).filter((p) => dryGround(bot, p)).sort((p, q) => q.distanceTo(me) - p.distanceTo(me))[0];
      if (!far || !(await skills.goToPosition(bot, far.x, far.y, far.z, 2))) return false;
    }
  }
  return good(spot(bot));
}

/** Closed in, digging on through rock costs little more than sitting there: only somebody almost dead stays put. */
export const leastHealth = (bot) => (skills.isSheltered(bot) ? 4 : 9);

async function quarry(bot, a) {
  const start = Date.now(); const from = inv(bot)[a.item] ?? 0;
  a._got = 0;
  const got = () => (a._got = (inv(bot)[a.item] ?? 0) - from);
  const least = leastHealth(bot); // read here, before it leaves its cell
  const why = () => turnBackReason({ least,
    health: bot.health, food: bot.food, carriesFood: Object.keys(inv(bot)).some((n) => bot.registry.foodsByName[n]), emptySlots: bot.inventory.emptySlotCount(),
    pickaxes: Object.keys(inv(bot)).filter((n) => n.endsWith('_pickaxe')).length, msLeft: MINUTES * 60_000 - (Date.now() - start),
  });
  const trip = { torches: [], lit: 0 };
  const stop = () => bot.interrupt_code || got() >= a.count;
  let ended = null; let closed = null;
  // The way it faces, or the next one round whose ground it has not dug out already.
  const facing = Math.round(((-bot.entity.yaw * 2) / Math.PI) + 6) % 4;
  const round = [0, 1, 3, 2].map((k) => DIRS[['south', 'west', 'north', 'east'][(facing + k) % 4]]);
  const whole = (d) => { const p = spot(bot).offset(d[0], 0, d[1]); return solid(bot, p) && solid(bot, p.offset(0, 1, 0)); };

  if (!inRock(bot, spot(bot))) {
    const not = []; const inside = skills.isSheltered(bot); // closed in: down from here, without opening it
    if (inside) await sink(bot);
    else if (!(await toFirmGround(bot, not))) return { got: got(), ended: 'it found no firm, dry ground near here to dig into' };
    let d = round.find(whole) ?? round[0]; let turns = 0;
    while (!stop() && !(ended = why()) && !inRock(bot, spot(bot))) {
      if ((await step(bot, d, -1)) === true) { rememberDug(bot, spot(bot)); turns = 0; continue; }
      if (++turns > 3) { // no way down here: another place
        not.push(spot(bot)); turns = 0;
        if (inside || not.length > 3 || !(await toFirmGround(bot, not))) { ended = 'the stairs could not go on'; break; }
        continue;
      }
      d = round[(round.indexOf(d) + 1) % 4];
    }
    if (!ended && !stop()) closed = await closeBehind(bot, d);
    round.sort((p, q) => (q === d) - (p === d));
  }
  let d = round.find(whole) ?? round[0]; let turns = 0; let leaks = 0;
  while (!ended && !stop() && !(ended = why())) {
    // where the rock over its head gives way to soil, the hall is coming out of the hill: deeper then, not on
    const deeper = !inRock(bot, spot(bot));
    if ((await step(bot, d, deeper ? -1 : 0)) !== true) {
      if (++turns > 3) { ended = 'the hall could not go on'; break; }
      d = round[(round.indexOf(d) + 1) % 4]; continue;
    }
    rememberDug(bot, spot(bot)); turns = 0;
    const me = spot(bot); const side = [-d[1], d[0]];
    for (const [s, h] of [[1, 1], [1, 0], [-1, 1], [-1, 0], [0, 2], [1, 2], [-1, 2]]) {
      if (stop()) break;
      const p = new Vec3(me.x + side[0] * s, me.y + h, me.z + side[1] * s);
      if (!DIGGABLE.test(nameAt(bot, p) ?? '')) continue; // open already, or nothing to break
      if (!(await clear(bot, p))) continue;
      if ((await plugLeaks(bot, [p])) === true) continue;
      // open water or lava behind it: put the block back, and go on in another direction
      const plug = PLUG.find((n) => inv(bot)[n]);
      if (++leaks > 3 || !plug || !(await skills.placeBlock(bot, plug, p.x, p.y, p.z, 'side', true))) ended = 'water or lava came in';
      d = round[(round.indexOf(d) + 1) % 4];
      break;
    }
    await torch(bot, trip);
  }
  await new Promise((r) => setTimeout(r, 600)); // the last drops
  return { got: got(), ended: got() >= a.count ? 'it has what it came for' : (ended ?? 'stopped'), way_in_closed: closed, torches: trip.lit };
}

export const QUARRY_SKILLS = {
  quarry: {
    description: 'One ready-made way to get much stone (or what the ground is made of) in one go, for up to 12 minutes, always of the same shape: stairs down until it is well inside the ground, the way in closed behind it, then a hall. Much faster and safer than collect for more than a few. It leaves a hall and nothing else; dig_way gives as much stone for each block broken, in a shape and to a place of its own choosing. item is what it should carry more of (cobblestone if left out), count how many more. Called again underground it goes on from there, and called where it is closed in it starts down from inside, without going out. To come out, go_to any place above: it digs its way.',
    args: { count: 'number', item: 'string?' },
    timeout_s: 900, retry_when: ['inventory', 'body'],
    needs: (bot, a) => {
      a.item ??= 'cobblestone';
      const miss = [];
      if (!Object.keys(inv(bot)).some((n) => n.endsWith('_pickaxe'))) miss.push('a pickaxe');
      if (bot.health <= leastHealth(bot)) miss.push('more health');
      if (bot.inventory.emptySlotCount() <= 1) miss.push('free slots in its inventory');
      return miss;
    },
    run: (bot, a) => keepDry(bot, () => quarry(bot, a)),
    done: (_bot, a) => a._got >= a.count,
  },
};
