// The build skill: carries out a design the caller gives (see design.js). Building again continues where it stopped.
import Vec3 from 'vec3';
import { DIRS } from './compile.js';
import { build, planFor, missingMaterials, scaffoldLeft, columnDone, columnPlan } from './builder.js';
import { matches, isEmpty } from './place.js';

const SCAFFOLD = ['dirt', 'cobblestone', 'cobbled_deepslate', 'netherrack', 'andesite', 'diorite', 'granite', 'tuff'];

export const BUILD_SKILLS = {
  build: {
    description: 'Build a design (a description: kind, purpose, footprint, floors, wall_height, roof, materials, symmetry, openings, decoration) with its front-left corner at x y z (ground level) and its front facing north, south, east or west. Counts materials first. Run it again to carry on where it stopped.',
    args: { design: 'object', x: 'number', y: 'number', z: 'number', facing: 'string' },
    timeout_s: 900, retry_when: ['inventory'],
    needs: (bot, a) => {
      if (!DIRS[a.facing]) return ['facing north, south, east or west'];
      if (!bot.blockAt(new Vec3(a.x, a.y, a.z))) return [`the place at ${a.x} ${a.y} ${a.z} to be loaded (go closer)`];
      const plan = planFor(bot, a);
      if (plan.questions.length) return plan.questions.map((q) => `an answer: ${q}`);
      const miss = missingMaterials(bot, plan);
      const designItems = new Set(plan.blocks.map((b) => b.block));
      if (plan.size.top - a.y > 3 && !bot.inventory.items().some((i) => SCAFFOLD.includes(i.name) && !designItems.has(i.name) && i.count >= 8)) {
        miss.push(`8 or more blocks to stand on while building high (${SCAFFOLD.filter((s) => !designItems.has(s)).slice(0, 3).join(', ')}), taken down afterwards`);
      }
      return miss;
    },
    run: (bot, a) => build(bot, a),
    done: (bot, a) => {
      const plan = planFor(bot, a);
      return !plan.questions.length && plan.blocks.every((b) => matches(bot.blockAt(new Vec3(b.x, b.y, b.z)), b))
        && plan.air.every((s) => isEmpty(bot.blockAt(new Vec3(s.x, s.y, s.z)))) && scaffoldLeft(bot, a, plan) === 0
        && (() => { const cp = columnPlan(bot, plan.columns); return plan.columns.filter((c) => !c.after).every((c) => columnDone(bot, c, cp)); })();
    },
  },
};
