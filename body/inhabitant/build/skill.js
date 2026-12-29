// The build skill: carries out a design the caller gives (see design.js). Building again continues where it stopped.
import Vec3 from 'vec3';
import { DIRS } from './compile.js';
import { matches, itemFor } from './place.js';
import { handWords } from '../hand.js';
import { goToPosition, log } from '../../src/agent/library/skills.js';
import { plotOf } from './site.js';
import { othersWalls, theirsInWay, wallWords } from './neighbours.js';
import { errandFor, fetchAll, waysIn } from '../obtain.js';
import { build, planFor, missingMaterials, materialsNeeded, nextItem, isBuilt, rockInWay } from './builder.js';

const SCAFFOLD = ['dirt', 'cobblestone', 'cobbled_deepslate', 'netherrack', 'andesite', 'diorite', 'granite', 'tuff'];

/** The next load: what the rest of the design takes, in the order it is built, and something to stand on. */
export function loadFor(bot, plan, level) {
  const need = materialsNeeded(bot, plan); const order = [...plan.foundation.map((f) => f.block), ...plan.blocks.map((b) => itemFor(b.block))]; const out = {}; let slots = 24;
  for (const k of [...new Set([...order, ...Object.keys(need)])]) { if (!need[k] || slots <= 0) continue; const n = Math.min(need[k], slots * 64); out[k] = n; slots -= Math.ceil(n / 64); }
  if (plan.blocks.some((b) => b.y - level > 3)) { const s = SCAFFOLD.find((x) => !need[x]); if (s) out[s] = 24; }
  return out;
}

export const BUILD_SKILLS = {
  build: {
    description: 'Build a design (a description: kind, purpose, footprint, floors, wall_height, roof, materials, symmetry, openings, decoration, contents) with its front-left corner at x y z (ground level) and its front facing north, south, east or west. It clears the site, lays the foundation, builds from the floor up and checks every block. fetch says how it comes by what it lacks: home (default) out of its own chests and by crafting and smelting, without going out for anything; none, only what it carries; or the ways of `get` it is willing to go, such as "chests, craft, gather", or all; within is how many blocks it will go for it. What was changed by hand since it was drawn stays as it was changed, unless as_drawn is yes. It stops when a material runs out, tells which, and run again it carries on where it stopped. Where somebody else\'s building stands in the way of it, it is not begun: owner_agreed true says that whoever built that has said yes to its coming down.',
    args: { design: 'object', x: 'number', y: 'number', z: 'number', facing: 'string', owner_agreed: 'boolean?', fetch: 'string?', within: 'number?', as_drawn: 'string?' },
    timeout_s: 1700, retry_when: ['inventory'],
    needs: (bot, a) => {
      if (!DIRS[a.facing]) return ['facing north, south, east or west'];
      if (!bot.blockAt(new Vec3(a.x, a.y, a.z))) return [`the place at ${a.x} ${a.y} ${a.z} to be loaded (go closer)`];
      const plan = planFor(bot, a);
      if (plan.questions.length) return plan.questions.map((q) => `an answer: ${q}`);
      if (!a.owner_agreed) {
        const o = othersWalls(bot, plotOf(plan, a.y)); const n = theirsInWay(bot, plan, o);
        if (n) return [`ground of its own, or the word of whoever built there: ${n} blocks of somebody else's building would have to come down for this. ${wallWords(o)}`];
      }
      // enough of what comes next to be worth the walk; what it lacks for later parts can come later
      if (a._stores && a.fetch !== 'none') return [];
      const next = nextItem(bot, plan);
      const have = bot.inventory.items().filter((i) => i.name === next).reduce((n, i) => n + i.count, 0);
      const miss = next && have < Math.min(16, materialsNeeded(bot, plan)[next] ?? 1) ? missingMaterials(bot, plan) : [];
      const designItems = new Set(plan.blocks.map((b) => b.block));
      // only when what comes next is out of reach from the ground: a floor was refused for want of blocks to climb on
      const first = plan.blocks.find((b) => !b.auto && !matches(bot.blockAt(new Vec3(b.x, b.y, b.z)), b));
      if (first && first.y - a.y > 3 && !bot.inventory.items().some((i) => SCAFFOLD.includes(i.name) && !designItems.has(i.name) && i.count >= 8)) {
        miss.push(`8 or more blocks to stand on while building high (${SCAFFOLD.filter((s) => !designItems.has(s)).slice(0, 3).join(', ')}), taken down afterwards`);
      }
      const rock = rockInWay(bot, plan); const n = Object.values(rock).reduce((s, v) => s + v, 0);
      if (n && !bot.inventory.items().some((i) => /_pickaxe$/.test(i.name))) miss.push(`a pickaxe: ${Object.entries(rock).map(([k, v]) => `${v} ${k}`).join(', ')} stand in the way of the design`);
      return miss;
    },
    run: async (bot, a) => {
      const hand = handWords(planFor(bot, a).by_hand); if (hand) log(bot, hand);
      if (!a._stores || a.fetch === 'none') return build(bot, a);
      const e = await errandFor(bot, a, 20, !a.fetch || a.fetch === 'home' ? ['chests', 'craft', 'smelt'] : waysIn(a.fetch)); let r; let last = null;
      for (let load = 0; load < 6 && !e.over; load++) {
        const plan = planFor(bot, a); const want = loadFor(bot, plan, a.y); await fetchAll(bot, e, want);
        if (bot.interrupt_code) break; if (Math.hypot(bot.entity.position.x - a.x, bot.entity.position.z - a.z) > 24) await goToPosition(bot, a.x, a.y + 1, a.z, 6);
        const rock = rockInWay(bot, planFor(bot, a)); if (Object.keys(rock).length && !bot.inventory.items().some((i) => /_pickaxe$/.test(i.name))) await e.get('stone_pickaxe', 1);
        r = await build(bot, a); if (isBuilt(bot, a) || !r?.placed) break; const out = r?.out_of ?? null; if (!out && r.placed < 4) break; if (out && out === last && !e.has(out)) break; last = out;
      }
      return { ...(r ?? { placed: 0 }), fetched: e.words() };
    },
    done: (bot, a) => isBuilt(bot, a),
  },
};
