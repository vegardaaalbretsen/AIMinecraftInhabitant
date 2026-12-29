import test from 'node:test';
import assert from 'node:assert/strict';
import { groundAt, places, placeWords } from './ground_find.js';

test('finds the level place by the water before the slope at its feet', () => {
  // a slope to the west, a meadow at 64 to the east with a brook at x 20, something built at 8..10
  const at = (x, z) => (x === 20 ? { y: 64, is: 'water' } : x >= 8 && x <= 10 && z >= 0 && z <= 3 ? { y: 66, is: 'made' } : { y: x < 4 ? 64 + (4 - x) : 64, is: 'earth', tree: false });
  const [p] = places(at, { x: 0, z: 0 }, { width: 5, length: 5, within: 24, water: true }); assert.equal(p.to_move, 0); assert.ok(p.water <= 1); assert.match(placeWords(p, 5, 5), /all level, water right beside it/);
  assert.ok(places(at, { x: 0, z: 0 }, { width: 5, length: 5, within: 12, most: 9 }).every((q) => q.x + 4 < 8 || q.x > 10 || q.z > 3 || q.z + 4 < 0), 'not where something stands');
});
test('grass and flowers are not the ground, and a tree is no hill', () => {
  const col = { 70: 'oak_leaves', 66: 'oak_log', 65: 'oak_log', 64: 'grass_block' }; assert.deepEqual(groundAt((x, y) => col[y] ?? 'air', 0, 0, 80), { y: 64, is: 'earth', tree: true }); assert.equal(groundAt(() => undefined, 0, 0, 80), null);
});
