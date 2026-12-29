// The build skill: carries out a design the caller gives (see design.js). Building again continues where it stopped.
import Vec3 from 'vec3';
import { DIRS } from './compile.js';
import { matches } from './place.js';
import { plotOf } from './site.js';
import { othersWalls, theirsInWay, wallWords } from './neighbours.js';
import { build, planFor, missingMaterials, materialsNeeded, nextItem, isBuilt, rockInWay } from './builder.js';

const SCAFFOLD = ['dirt', 'cobblestone', 'cobbled_deepslate', 'netherrack', 'andesite', 'diorite', 'granite', 'tuff'];

export const BUILD_SKILLS = {
  build: {
    description: 'Build a design (a description: kind, purpose, footprint, floors, wall_height, roof, materials, symmetry, openings, decoration, contents) with its front-left corner at x y z (ground level) and its front facing north, south, east or west. It clears the site, lays the foundation, builds from the floor up and checks every block. It needs only enough for the next part of the work: it places what it carries, stops when a material runs out, and run again it carries on where it stopped. Where somebody else\'s building stands in the way of it, it is not begun: owner_agreed true says that whoever built that has said yes to its coming down.',
    args: { design: 'object', x: 'number', y: 'number', z: 'number', facing: 'string', owner_agreed: 'boolean?' },
    timeout_s: 900, retry_when: ['inventory'],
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
    run: (bot, a) => build(bot, a),
    done: (bot, a) => isBuilt(bot, a),
  },
};
