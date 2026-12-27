import { test } from 'node:test';
import assert from 'node:assert/strict';
import Vec3 from 'vec3';
import { installDry, keepDry, mineDry } from './dry.js';
import pathfinderPkg from 'mineflayer-pathfinder';

test('ore and rock are mined dry; what lies or grows in water is not', () => {
  for (const n of ['iron', 'diamond_ore', 'deepslate_iron_ore', 'stone']) assert.equal(mineDry(n), true, n);
  for (const n of ['clay', 'kelp', 'sand', 'oak_log', 'prismarine']) assert.equal(mineDry(n), false, n);
});

test('while it keeps dry no step takes the head under water, and it mines only from a floor or a block it puts down', async () => {
  const wet = (p) => p.y <= 5;
  class Movements { constructor(bot) { this.bot = bot; } getBlock(p, dx, dy, dz) { return { liquid: wet({ y: p.y + dy }) }; } getNeighbors(n) { return [{ x: 0, y: n.y - 1, z: 0 }, { x: 1, y: n.y, z: 0 }]; } }
  class GoalLookAtBlock { constructor(pos, world) { this.pos = pos; this.world = world; } isEnd() { return true; } }
  installDry({ Movements, goals: { GoalLookAtBlock } });
  installDry(pathfinderPkg);
  const world = { getBlock: (p) => (p.x === 1 ? { name: 'stone', boundingBox: 'block' } : { name: p.x === 2 ? 'air' : 'water', boundingBox: 'empty' }) };
  const bot = { world }; const m = new Movements(bot); const goal = new GoalLookAtBlock(new Vec3(3, 5, 0), world);
  assert.equal(m.getNeighbors({ x: 0, y: 5, z: 0 }).length, 2);
  await keepDry(bot, async () => {
    assert.deepEqual(m.getNeighbors({ x: 0, y: 5, z: 0 }).map((n) => n.y), [5]);
    assert.equal(m.getNeighbors({ x: 0, y: 3, z: 0 }).length, 2, 'under water already: every way out is open');
    assert.equal(goal.isEnd({ x: 0, y: 5, z: 0 }), false);
    assert.equal(goal.isEnd({ x: 1, y: 5, z: 0 }), true);
    assert.equal(goal.isEnd({ x: 2, y: 5, z: 0, toPlace: [{}] }), true, 'a block put down over air');
    assert.equal(goal.isEnd({ x: 0, y: 5, z: 0, toPlace: [{}] }), false, 'not over water');
  });
  assert.equal(goal.isEnd({ x: 0, y: 5, z: 0 }), true);
});
