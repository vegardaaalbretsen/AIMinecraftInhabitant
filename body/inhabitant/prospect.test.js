import { test } from 'node:test';
import assert from 'node:assert/strict';
import Vec3 from 'vec3';
import { buried, clear, dryGround, mustGoBack, onGround, ORE_HEIGHTS, ownDigging, PROSPECT_SKILLS, rememberDug } from './prospect.js';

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

test('its own tunnel is no cave to discover, for it alone and in that dimension', () => {
  const bot = { username: 'A', game: { dimension: 'overworld' } };
  rememberDug(bot, P);
  assert.equal(ownDigging(bot, P.offset(1, 0, 2)), true);
  assert.equal(ownDigging(bot, P.offset(5, 0, 0)), false);
  assert.equal(ownDigging({ ...bot, username: 'B' }, P), false);
  assert.equal(ownDigging({ ...bot, game: { dimension: 'the_nether' } }, P), false);
});

test('it walks back out when in trouble, not because a tunnel ended', () => {
  assert.equal(mustGoBack('hurt'), true);
  assert.equal(mustGoBack('its pockets are full'), true);
  assert.equal(mustGoBack('the tunnel could not go on'), false);
  assert.equal(mustGoBack('it saw all of the cave it could reach'), false);
});

test('a tunnel does not take away what somebody has put there', async () => {
  for (const name of ['chest', 'furnace', 'white_bed', 'oak_door', 'crafting_table']) assert.equal(await clear(world(() => name), P), false, name);
});
