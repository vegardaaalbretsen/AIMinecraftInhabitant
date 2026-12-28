import { test } from 'node:test';
import assert from 'node:assert/strict';
import { closedSpace } from './possible.js';
const world = (air, over = {}) => (p) => (air(p) ? { boundingBox: 'empty', skyLight: 0, ...over } : { boundingBox: 'block' });
const hall = (p) => p.y >= 10 && p.y <= 11 && p.z === 0 && p.x >= 0 && p.x < 20;
test('a tunnel it closed behind it is a closed space, and one with a way out is not', () => {
  assert.deepEqual(closedSpace(world(hall), { x: 0, y: 10, z: 0 }), { cells: 40 });
  assert.equal(closedSpace(world((p) => hall(p) || p.x === 19 && p.z === 0 && p.y > 10), { x: 0, y: 10, z: 0 }), null);
});
test('it does not claim to know what lies where it has not seen', () => assert.equal(closedSpace(world(hall), { x: 0, y: 10, z: 0 }, (p) => p.x < 9), null));
