import { test } from 'node:test';
import assert from 'node:assert/strict';
import Vec3 from 'vec3';
import { buried, dryGround, onGround, ORE_HEIGHTS, PROSPECT_SKILLS } from './prospect.js';

/** A world given by a function from x, y, z to a block name. */
const world = (at) => ({
  blockAt(p) { const name = at(p.x, p.y, p.z); return { name, position: p, boundingBox: /air|water|lava|torch/.test(name) ? 'empty' : 'block' }; },
});
const P = new Vec3(0, 64, 0);

test('on dry land it may start digging, but it is not inside the ground there', () => {
  const bot = world((x, y) => (y < 64 ? 'dirt' : 'air'));
  assert.equal(onGround(bot, P), true);
  assert.equal(dryGround(bot, P), true);
  assert.equal(buried(bot, P), false);
});

test('beside a lake it does not start digging', () => {
  const bot = world((x, y) => (y >= 64 ? 'air' : x >= 3 && y >= 60 ? 'water' : 'sand'));
  assert.equal(onGround(bot, P), true);
  assert.equal(dryGround(bot, P), false);
});

test('water it cannot see under the ground does not stop it', () => {
  const bot = world((x, y) => (y >= 64 ? 'air' : x >= 3 && y === 62 ? 'water' : 'stone'));
  assert.equal(dryGround(bot, P), true);
});

test('a thin roof, a tree or a bridge on water is not inside the ground; real rock overhead is', () => {
  assert.equal(buried(world((x, y) => (y < 64 || y === 66 ? 'stone' : 'air')), P), false);
  assert.equal(buried(world((x, y) => (y < 64 ? 'dirt' : y > 66 ? 'oak_leaves' : 'air')), P), false);
  const bridge = world((x, y) => (y === 63 ? 'cobblestone' : y < 63 ? 'water' : 'air'));
  assert.equal(buried(bridge, P), false);
  assert.equal(onGround(bridge, P), false);
  assert.equal(buried(world((x, y) => (y === 64 || y === 65 ? 'air' : 'stone')), P), true);
});

test('the heights of ore are told for every ore, in alphabetical order, so none is pushed', () => {
  const over = [...ORE_HEIGHTS.split('In the nether')[0].matchAll(/(?:: |; )([a-z]+) /g)].map((m) => m[1]);
  assert.deepEqual(over, ['coal', 'copper', 'diamond', 'emerald', 'gold', 'iron', 'lapis', 'redstone']);
  assert.ok(PROSPECT_SKILLS.prospect.description.includes(ORE_HEIGHTS));
});
