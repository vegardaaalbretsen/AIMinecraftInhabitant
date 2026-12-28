import { test } from 'node:test';
import assert from 'node:assert/strict';
import { waysDown, REACH } from './footing.js';

test('before digging down it is seen which way runs into water and which way the slope falls off', () => {
  // flat ground at 63; a lake from x 5 on; a cliff from z 4 on; under the ground to the west water that nobody can see
  const blockAt = (p) => ({ name: p.x < -2 && p.y === 60 ? 'water' : p.x >= 5 ? (p.y <= 62 ? 'water' : 'air') : p.z >= 4 ? (p.y <= 50 ? 'stone' : 'air') : p.y <= 63 ? 'grass_block' : 'air' });
  const w = waysDown(blockAt, { x: 0, y: 64, z: 0 });
  assert.deepEqual(w.east, { free: 4, then: 'water' }); assert.deepEqual(w.south, { free: 3, then: 'a drop' });
  assert.deepEqual(w.north, { free: REACH, then: null }); assert.deepEqual(w.west, { free: REACH, then: null }, 'what lies under the ground is not told');
});
