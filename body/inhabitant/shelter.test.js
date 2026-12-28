import { test } from 'node:test';
import assert from 'node:assert/strict';
import Vec3 from 'vec3';
import { isHostile } from '../src/agent/library/mobs.js';
import { isNight, near } from './helpers.js';
import { goodSpot } from './shelter.js';
import { legEnd, landAt, WAYS } from './search.js';

const ground = (put = {}) => ({ blockAt: (p) => { const name = put[`${p.x},${p.y},${p.z}`] ?? (p.y >= 0 ? 'air' : 'dirt'); return { name, boundingBox: /^(air|water|snow)$/.test(name) ? 'empty' : 'block' }; } });
test('it digs in on flat firm ground, not on a treetop, a slope or beside water', () => {
  const p = new Vec3(0, 0, 0);
  assert.equal(goodSpot(ground(), p), true);
  assert.equal(goodSpot(ground({ '0,0,0': 'snow' }), p), true);
  assert.equal(goodSpot(ground({ '0,-1,0': 'spruce_leaves' }), p), false);
  assert.equal(goodSpot(ground({ '1,-1,0': 'air' }), p), false);
  assert.equal(goodSpot(ground({ '0,0,1': 'water' }), p), false);
});
test('a search stays on top of the land, whatever caves and trees there are', () => {
  const at = (cols) => ({ blockAt: (p) => { const name = cols[p.y] ?? (p.y < 64 ? 'stone' : 'air'); return { name, boundingBox: /^(air|water|cave_air)$/.test(name) ? 'empty' : 'block' }; } });
  assert.equal(landAt(at({ 20: 'cave_air', 21: 'cave_air', 70: 'spruce_leaves' }), 0, 0, 66), 64);
  assert.equal(landAt(at({ 64: 'water', 63: 'water' }), 0, 0, 66), 64);
  assert.equal(landAt({ blockAt: () => null }, 0, 0, 66), null);
});
test('a leg of a search goes the way that was asked, and turns by degrees', () => {
  const from = { x: 10, z: 10 };
  assert.deepEqual(legEnd(from, WAYS.north, 0), { x: 10, z: -14 }); assert.deepEqual(legEnd(from, WAYS.east, 90), { x: 10, z: 34 });
});
test('thunder on a clear day is no night', () => {
  const at = (timeOfDay, more) => isNight({ time: { timeOfDay }, thunderState: 0, isRaining: false, ...more });
  assert.deepEqual([at(5000), at(5000, { thunderState: 1 }), at(5000, { thunderState: 1, isRaining: true }), at(15000)], [false, false, true, true]);
});
test('a bed of any colour is found by its ending', () => {
  const block = { name: 'black_bed', position: new Vec3(1, 2, 3) };
  const bot = { findBlocks: ({ matching }) => (matching(block) ? [block.position] : []), blockAt: () => block };
  assert.equal(near(bot, '*_bed', 32), block); assert.equal(near(bot, ['black_bed'], 32), block); assert.equal(near(bot, ['*_door', 'bed'], 32), null);
});
test('fish are no enemies, slimes and zombies are', () => {
  const mob = (name, type = 'mob') => isHostile({ id: name, name, type, metadata: [] });
  assert.deepEqual(['salmon', 'cod', 'copper_golem', 'slime', 'phantom'].map((n) => mob(n)), [false, false, false, true, true]); assert.equal(mob('zombie', 'hostile'), true);
});
