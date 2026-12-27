import { test } from 'node:test';
import assert from 'node:assert/strict';
import Vec3 from 'vec3';
import { goodSpot, stayIn } from './shelter.js';
import { legEnd, WAYS } from './search.js';

const ground = (put = {}) => ({ blockAt: (p) => { const name = put[`${p.x},${p.y},${p.z}`] ?? (p.y >= 0 ? 'air' : 'dirt'); return { name, boundingBox: /^(air|water|snow)$/.test(name) ? 'empty' : 'block' }; } });
test('it digs in on flat firm ground, not on a treetop, a slope or beside water', () => {
  const p = new Vec3(0, 0, 0);
  assert.equal(goodSpot(ground(), p), true);
  assert.equal(goodSpot(ground({ '0,0,0': 'snow' }), p), true);
  assert.equal(goodSpot(ground({ '0,-1,0': 'spruce_leaves' }), p), false);
  assert.equal(goodSpot(ground({ '1,-1,0': 'air' }), p), false);
  assert.equal(goodSpot(ground({ '0,0,1': 'water' }), p), false);
});
test('it stays in from late afternoon to morning, and never through a day', () => {
  assert.deepEqual([500, 6000, 9000, 12600, 23600, 23950].map((t) => stayIn(t).stay), [false, false, true, true, true, false]);
});
test('a leg of a search goes the way that was asked, and turns by degrees', () => {
  const from = { x: 10, z: 10 };
  assert.deepEqual(legEnd(from, WAYS.north, 0), { x: 10, z: -14 }); assert.deepEqual(legEnd(from, WAYS.east, 90), { x: 10, z: 34 });
});
