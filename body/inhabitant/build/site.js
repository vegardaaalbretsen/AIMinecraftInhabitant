// Making a plot ready to build on: what stands on it comes off, holes in it are filled, and it is level. Plots used to
// be cleared only by `build`, block for block of the design, and nobody ever got so far: five days on there were
// pillars, plugs and holes all over the place where the homes were to come, and not one wall.
import Vec3 from 'vec3';
import * as skills from '../../src/agent/library/skills.js';
import { FURNITURE } from '../room.js';
import { isEmpty, matches, placeOriented } from './place.js';
import { othersWalls, wallWords } from './neighbours.js';
import { clear, noGround, approach, planFor, SCAFFOLD } from './builder.js';

const UP = 8; const TREE_UP = 24; const DEEP = 4;
export const MARGIN = 2; // room to walk round what is to stand there
export const WIDEST = 40;
// Somebody has made this to stay: it is told of and left alone. Loose cobble and earth are what pillars, plugs and night walls are made of.
const MADE = /_planks$|brick|glass|_door$|_stairs$|_slab$|_fence(_gate)?$|_wall$|_wool$|polished|^stripped|^smooth_|lantern|ladder|_sign$|trapdoor|concrete|_path$|^farmland$|^wheat$|^carrots$|^potatoes$|^beetroots$|_carpet$|scaffolding/;
const WET = /water|lava/;
const inv = (bot) => { const c = {}; for (const it of bot.inventory.items()) c[it.name] = (c[it.name] ?? 0) + it.count; return c; };

/** The plot for a design: what it covers and a way round it. */
export function plotOf(plan, level) {
  const body = plan.blocks.filter((b) => !['roof', 'details', 'decoration', 'contents'].includes(b.group));
  const spots = body.length ? body : [...plan.blocks, ...plan.columns]; const at = (k, f) => f(...spots.map((s) => s[k]));
  return { x0: at('x', Math.min) - MARGIN, x1: at('x', Math.max) + MARGIN, z0: at('z', Math.min) - MARGIN, z1: at('z', Math.max) + MARGIN, y: level, want: new Map(plan.blocks.map((b) => [`${b.x},${b.y},${b.z}`, b])) };
}

/** The plot an action means: the one its design needs, or the one it names by its north-west corner. */
export function plotFor(bot, a) {
  if (a.design) { const plan = planFor(bot, a); return plan.questions.length ? null : { ...plotOf(plan, a.y), agreed: !!a.owner_agreed, take: new Set([...plan.blocks, ...plan.air].map((s) => `${s.x},${s.y},${s.z}`)) }; }
  return { x0: a.x, x1: a.x + a.width - 1, z0: a.z, z1: a.z + a.length - 1, y: a.y, ...(a.owner_agreed ? { agreed: true } : {}) };
}

/** What there is to do on a plot. Changes nothing. @returns {{loaded:boolean, above:any[], holes:any[], kept:Record<string,number>, wet:number}} */
export function siteWork(bot, { x0, x1, z0, z1, y, agreed = false, want = null, take = null }) {
  const above = []; const holes = []; const kept = {}; let wet = 0; let right = 0; const others = othersWalls(bot, { x0, x1, z0, z1, y });
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
    const at = (h) => bot.blockAt(new Vec3(x, h, z), false);
    if (!at(y)) return { loaded: false, above, holes, kept, wet };
    for (let h = y + 1; h <= y + TREE_UP; h++) {
      const b = at(h); if (!b || isEmpty(b)) continue;
      const w = want?.get(`${x},${h},${z}`); if (w && matches(b, w)) { right++; continue; } // a block of the very building the plot is for, in its place
      if (h > y + UP && !/_log$/.test(b.name)) continue; // leaves without a trunk fall by themselves
      if (agreed && (!take || take.has(`${x},${h},${z}`)) && others?.cells.has(`${x},${h},${z}`) && !FURNITURE.test(b.name)) { above.push({ x, y: h, z }); continue; }
      if ((FURNITURE.test(b.name) && !/torch$/.test(b.name)) || MADE.test(b.name) || others?.cells.has(`${x},${h},${z}`)) kept[b.name] = (kept[b.name] ?? 0) + 1;
      else above.push({ x, y: h, z });
    }
    if (!noGround(at(y))) continue;
    if (WET.test(at(y)?.name ?? '')) wet++;
    let low = y; while (low > y - DEEP && noGround(at(low - 1))) low--;
    // a shaft is given a lid of one block; a hollow is filled up from its bottom
    if (low <= y - DEEP) holes.push({ x, y, z }); else for (let h = low; h <= y; h++) holes.push({ x, y: h, z });
  }
  return { loaded: true, above, holes, kept, wet, ...(right ? { right } : {}), ...(others ? { others } : {}) };
}

/** What still has to be done there, in words, or null. */
export const siteWords = (w) => [w.above.length && `${w.above.length} blocks still stand on it`, w.holes.length && `${w.holes.length} blocks of hole are not filled`].filter(Boolean).join(' and ') || null;

/** The next of a list, nearest first: it works its way across instead of running to and fro. */
function nearest(bot, list) { const p = bot.entity.position; let best = 0; for (let i = 1; i < list.length; i++) if (p.distanceTo(new Vec3(list[i].x, list[i].y, list[i].z)) < p.distanceTo(new Vec3(list[best].x, list[best].y, list[best].z))) best = i; return list.splice(best, 1)[0]; }

/** Takes up what lies about on the plot: it is what the holes are filled with. */
export async function takeUp(bot, { x0, x1, z0, z1, y }) {
  const lies = () => Object.values(bot.entities).filter((e) => e.name === 'item' && e.position.x >= x0 - 2 && e.position.x <= x1 + 3 && e.position.z >= z0 - 2 && e.position.z <= z1 + 3 && Math.abs(e.position.y - y) < 5);
  const been = new Set(); const until = Date.now() + 40_000;
  while (!bot.interrupt_code && Date.now() < until) {
    const next = lies().filter((e) => !been.has(e.id)).sort((p, q) => p.position.distanceTo(bot.entity.position) - q.position.distanceTo(bot.entity.position))[0]; if (!next) break;
    been.add(next.id); await skills.goToPosition(bot, next.position.x, next.position.y, next.position.z, 0.8);
  }
  await new Promise((r) => setTimeout(r, 500));
}

export async function makeReady(bot, plot) {
  bot.modes?.pause?.('unstuck');
  const stats = { cleared: 0, filled: 0 }; let why = null; const stop = () => !!bot.interrupt_code; const none = new Set();
  const loose = () => SCAFFOLD.find((n) => (inv(bot)[n] ?? 0) > 0) ?? null;
  for (let round = 0; round < 5 && !stop() && !why; round++) {
    const w = siteWork(bot, plot); const before = stats.cleared + stats.filled;
    if (!w.loaded) { why = 'the place is not in sight from here'; break; }
    if (!w.above.length && !w.holes.length) break;
    for (let h = Math.max(plot.y, ...w.above.map((p) => p.y)); h > plot.y && !stop() && !why; h--) {
      const layer = w.above.filter((p) => p.y === h);
      while (layer.length && !stop()) { const p = nearest(bot, layer); try { if (await clear(bot, new Vec3(p.x, p.y, p.z), none, loose())) stats.cleared++; } catch (e) { why = e.message; break; } }
    }
    if (w.above.length && !why && !stop()) await takeUp(bot, plot);
    for (let h = plot.y - DEEP; h <= plot.y && !stop() && !why; h++) {
      const layer = siteWork(bot, plot).holes.filter((p) => p.y === h);
      while (layer.length && !stop()) {
        const block = loose(); if (!block) { why = 'it has no more earth or loose stone to fill holes with'; break; }
        const p = nearest(bot, layer); const v = new Vec3(p.x, p.y, p.z);
        if (!(await approach(bot, v, none, null))) continue;
        try { await placeOriented(bot, { ...p, block, props: {} }); stats.filled++; } catch { /* from another side, the next round */ }
      }
    }
    if (stats.cleared + stats.filled === before) break;
  }
  bot.setControlState('sneak', false);
  const left = siteWork(bot, plot); const rest = left.loaded ? siteWords(left) : 'it is out of sight'; const kept = Object.entries(left.kept).map(([k, n]) => `${n} ${k}`).join(', ');
  const told = [left.right && `${left.right} blocks of the design stood in their place already and were left`, `${stats.cleared} blocks taken off the plot and ${stats.filled} put into its holes`, rest ?? 'it is bare and level', why, kept && `left standing, for somebody has made it: ${kept}`, left.others && `${wallWords(left.others)}. That ground is taken`].filter(Boolean).join('; ');
  if (rest) bot.output = `${bot.output ?? ''}${told}\n`;
  return { ...stats, left: rest, told };
}

export const SITE_SKILLS = {
  clear_site: {
    description: 'Make a plot ready to build on, or tidy a piece of land: fells the trees on it, takes away all pillars, loose blocks, earth and rock above y, fills the holes in it and leaves it bare and level at height y. x z is its north-west corner, width goes east and length goes south, at most 40 each; y is the height of the top block of the ground. Furniture and what somebody has built of worked materials stays. For the site of the design in the plan no arguments are needed. Broken off, it goes on where it was. owner_agreed true takes a neighbour\'s walls off it too: for when whoever built them has said yes to that.',
    args: { x: 'number?', y: 'number?', z: 'number?', width: 'number?', length: 'number?', design: 'object?', facing: 'string?', owner_agreed: 'boolean?' },
    timeout_s: 900, retry_when: ['inventory'],
    needs: (bot, a) => {
      if (!a.design && ![a.x, a.y, a.z, a.width, a.length].every(Number.isInteger)) return ['x, y, z, width and length in whole numbers'];
      if (!a.design && [a.width, a.length].some((n) => n < 1 || n > WIDEST)) return [`a width and length from 1 to ${WIDEST}`];
      const plot = plotFor(bot, a); if (!plot) return ['a design with nothing left open'];
      const w = siteWork(bot, plot); if (!w.loaded) return [`the place at ${plot.x0} ${plot.y} ${plot.z0} to be loaded (go closer)`];
      const rock = w.above.filter((p) => /pickaxe/.test(bot.blockAt(new Vec3(p.x, p.y, p.z), false)?.material ?? '')).length;
      return rock && !bot.inventory.items().some((i) => /_pickaxe$/.test(i.name)) ? [`a pickaxe: ${rock} blocks of rock stand on that plot`] : [];
    },
    run: async (bot, a) => (a._did = await makeReady(bot, plotFor(bot, a))),
    done: (_bot, a) => !!a._did && !a._did.left,
  },
};
