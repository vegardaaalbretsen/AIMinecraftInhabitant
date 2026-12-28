// Digging one stretch of way: which direction, up, down or level, how long, how wide and how high is for the mind to say.
// Stairs, a passage, a cellar, a mine of its own pattern: all are stretches after one another. There was a ready-made
// quarry beside it, always of one shape; six of seven stones came from that, and everybody dug the same hole.
//
// Fair play: it goes where it was told, whatever lies beside it, and says only what it has seen.
import * as skills from '../src/agent/library/skills.js';
import { inv } from './helpers.js';
import { keepDry } from './dry.js';
import { sink } from './inside.js';
import { DIRS, GROUND, PLUG, spot, solid, nameAt, buried, step, clear, plugLeaks, torch, rememberDug, ownDigging, turnBackReason, oreKnown } from './prospect.js';

/** Closed in, digging on through rock costs little more than sitting there: only somebody almost dead stays put. */
export const leastHealth = (bot) => (skills.isSheltered(bot) ? 4 : 9);

const MINUTES = 12;
const SLOPES = { down: -1, level: 0, up: 1 };
const between = (n, lo, hi, other) => Math.min(hi, Math.max(lo, Math.round(n ?? other)));

/** The cells of one step of the way, as [x, y, z] from where its feet come to stand. On stairs one more in height, to walk under. */
export function section(d, dy, width, height) {
  const out = []; const left = Math.floor((width - 1) / 2);
  for (let r = 0; r < height + (dy ? 1 : 0); r++) for (let s = -left; s < width - left; s++) out.push([-d[1] * s, r, d[0] * s]);
  return out;
}

const SHUT = new Set(); // what it set itself to close a way behind it: it may open that again

/** What stands in the way that is no ground: a trunk, a wall, a chest. Deep in the ground cobblestone is a hole it closed itself. */
function inTheWay(bot, p) {
  const n = nameAt(bot, p); if (n && solid(bot, p) && bot.inhabitant?.leftovers?.isBuilt?.({ name: n, position: p })) return `${n} of a building`;
  if (!n || !solid(bot, p) || GROUND.test(n) || /^(snow|\w*ice|obsidian|magma_block|\w*amethyst\w*|sculk\w*)$/.test(n)) return null;
  return SHUT.has(`${p}`) || (/^cobble/.test(n) && (buried(bot, p) || ownDigging(bot, p, 1))) ? null : n;
}

/** What stopped it, seen where it stopped: "could not get further" sent three people into the same sea all day long. */
export function ahead(blockAt, next, cells) {
  const at = (p) => `${p.x} ${p.y} ${p.z}`; const round = [...cells, ...cells.flatMap((c) => [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0], [0, 1, 0]].map((o) => c.offset(...o)))];
  const wet = round.find((p) => /water|lava/.test(blockAt(p)?.name ?? ''));
  if (wet) { const liquid = blockAt(wet).name; let deep = 0; while (deep < 12 && blockAt(wet.offset(0, -deep, 0))?.name === liquid) deep++; return `${liquid} lies ahead at ${at(wet)}${deep > 1 ? `, ${deep} deep` : ''}${wet.y >= 60 && wet.y <= 63 && liquid === 'water' ? ', as high as the sea: near the shore every way down comes out in it, further inland or from higher ground it does not' : ''}`; }
  const under = next.offset(0, -1, 0); if (blockAt(under)?.boundingBox === 'empty') return `there is no ground ahead: open air at ${at(under)}, a slope, a drop or a cave`;
  const left = cells.find((p) => blockAt(p)?.boundingBox === 'block'); if (left) return `${blockAt(left).name} at ${at(left)} would not break`;
  return `it could not walk on to ${at(next)}`;
}

async function way(bot, a) {
  const start = Date.now(); const d = DIRS[a.direction]; const dy = SLOPES[a.slope ?? 'level'];
  const length = between(a.length, 1, 100, 10); const width = between(a.width, 1, 5, 1); const height = between(a.height, 2, 4, 2);
  const had = { ...inv(bot) }; const known = oreKnown(bot); const seen = {}; const trip = { torches: [], lit: 0 }; const least = leastHealth(bot);
  a._dug = 0; a._why = null;
  const enough = () => a.count != null && (inv(bot)[a.item ?? 'cobblestone'] ?? 0) - (had[a.item ?? 'cobblestone'] ?? 0) >= a.count;
  const look = () => { let n = 0; for (const [k, name] of oreKnown(bot)) if (!known.has(k)) { known.set(k, name); n++; const [x, y, z] = k.split(',').map(Number); (seen[name] ??= { count: 0, nearest: { x, y, z } }).count++; } return n; };
  const trouble = () => turnBackReason({ least, health: bot.health, food: bot.food, carriesFood: Object.keys(inv(bot)).some((n) => bot.registry.foodsByName[n]), emptySlots: bot.inventory.emptySlotCount(),
    pickaxes: Object.keys(inv(bot)).filter((n) => n.endsWith('_pickaxe')).length, msLeft: MINUTES * 60_000 - (Date.now() - start) });
  if (a.x != null && a.z != null) { // from a place it named
    const y = a.y ?? spot(bot).y; await skills.goToPosition(bot, a.x, y, a.z, 1);
    if (Math.hypot(spot(bot).x - a.x, spot(bot).z - a.z) > 3) { if (!bot.interrupt_code) skills.log(bot, `It did not get to ${a.x} ${y} ${a.z}, where it was to begin.`); return { length: 0, ended: 'it did not get to where it was to begin' }; }
  }
  if (dy < 0 && skills.isSheltered(bot) && !buried(bot, spot(bot))) await sink(bot); // closed in near the surface: down from here, without opening it
  const from = spot(bot); let ended = null;
  while (a._dug < length && !ended && !bot.interrupt_code) {
    if ((ended = trouble())) break;
    const next = spot(bot).offset(d[0], dy, d[1]);
    const cells = section(d, dy, width, height).map(([x, y, z]) => next.offset(x, y, z));
    const foreign = cells.map((p) => inTheWay(bot, p)).find(Boolean); if (foreign) { const p = cells.find((c) => inTheWay(bot, c)); ended = `${foreign} stands in the way at ${p.x} ${p.y} ${p.z}, which is no ground; \`dig\` takes away a single block, if that one may go`; break; }
    const went = await step(bot, d, dy);
    if (went !== true) { if (!bot.interrupt_code) ended = ahead((p) => bot.blockAt(p, false), next, cells); break; }
    a._dug++; rememberDug(bot, spot(bot));
    for (const p of cells) {
      if (bot.interrupt_code || !solid(bot, p)) continue;
      if (!(await clear(bot, p))) continue; // what cannot be broken stays
      if ((await plugLeaks(bot, [p])) === true) continue;
      const plug = PLUG.find((n) => inv(bot)[n]); if (plug) await skills.placeBlock(bot, plug, p.x, p.y, p.z, 'side', true);
      ended = 'water or lava came in'; break;
    }
    await torch(bot, trip);
    if (look() && a.stop_at_ore === 'yes') ended ??= a._why = 'it saw ore it had not seen before';
    if (enough()) ended ??= a._why = 'it has what it came for';
  }
  let closed;
  if (a.close_behind === 'yes' && a._dug && !bot.interrupt_code) { // the cut it came through, filled again
    const back = spot(bot).offset(-d[0], 0, -d[1]); closed = true;
    for (const [x, y, z] of section(d, 1, width, height)) { const p = back.offset(x, y, z); if (solid(bot, p)) continue; const plug = PLUG.find((n) => inv(bot)[n]); if (plug) await skills.placeBlock(bot, plug, p.x, p.y, p.z, 'side', true); closed &&= solid(bot, p); if (solid(bot, p)) SHUT.add(`${p}`); }
  }
  await new Promise((r) => setTimeout(r, 600)); // the last drops
  const now = inv(bot); const at = (p) => ({ x: p.x, y: p.y, z: p.z });
  a._whole = a._dug >= length; if (!a._whole && ended) skills.log(bot, `It ended after ${a._dug} blocks: ${ended}.`);
  return { from: at(from), to: at(spot(bot)), length: a._dug, got: Object.fromEntries(Object.keys(now).filter((n) => now[n] > (had[n] ?? 0)).map((n) => [n, now[n] - (had[n] ?? 0)])), ore_seen: seen, torches: trip.lit,
    ended: a._whole ? 'as long as it should be' : (ended ?? 'stopped'), ...(closed === undefined ? {} : { closed_behind: closed }) };
}

export const WAY_SKILLS = {
  dig_way: {
    description: 'Dig one stretch of way or room, in a shape of its own choosing, and stand at its end: direction (north, south, east, west), slope (down or up for stairs of one block a step, level if left out), length in blocks (up to 100), width (1 to 5, else 1) and height (2 to 4, else 2). It begins where it stands, or at x y z when given: it walks there first. All that breaks is picked up, stone as well as any ore in the way: each block of length gives width times height, so 10 long, 5 wide and 4 high is 200. Stretches after one another make any shape: stairs that turn, a passage home, a cellar, a mine with branches of any spacing. It can end sooner: with item and count when it carries that many more, with stop_at_ore yes when it sees ore it had not seen. close_behind yes fills the cut behind it at the end. Lights the way with torches it carries, stops before trunks, walls and other things that are no ground, and says which ore it saw.',
    args: { direction: 'string', slope: 'string?', length: 'number', x: 'number?', y: 'number?', z: 'number?', width: 'number?', height: 'number?', item: 'string?', count: 'number?', stop_at_ore: 'string?', close_behind: 'string?' },
    timeout_s: 900, retry_when: ['inventory', 'body'],
    needs: (bot, a) => {
      const miss = [];
      if (!DIRS[a.direction]) miss.push('direction to be north, south, east or west');
      if (a.slope && !(a.slope in SLOPES)) miss.push('slope to be down, level or up');
      if (!Object.keys(inv(bot)).some((n) => n.endsWith('_pickaxe'))) miss.push('a pickaxe');
      if (bot.health <= leastHealth(bot)) miss.push('more health');
      if (bot.inventory.emptySlotCount() <= 1) miss.push('free slots in its inventory');
      return miss;
    },
    run: (bot, a) => keepDry(bot, () => way(bot, a)),
    done: (_bot, a) => !!a._whole || !!a._why,
  },
};
