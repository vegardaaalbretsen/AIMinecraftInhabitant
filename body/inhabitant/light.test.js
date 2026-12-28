import { test } from 'node:test';
import assert from 'node:assert/strict';
import { darkSpots } from './light.js';

const world = (light, sky = 0) => (p) => (p.y > 63 ? { name: 'air', boundingBox: 'empty', light: light(p), skyLight: sky } : { name: 'stone', boundingBox: 'block' });
const me = { x: 0, y: 64, z: 0 };
test('creatures come out where no light reaches, and nowhere else', () => {
  const lit = darkSpots(world(() => 5), me, false); assert.ok(lit.spots > 200); assert.equal(lit.dark, 0);
  const half = darkSpots(world((p) => (p.x > 3 ? 0 : 7)), me, false); assert.ok(half.dark > 50); assert.equal(half.nearest.x, 4);
  assert.ok(darkSpots(world(() => 0, 15), me, false).dark > 200, 'open ground at night');
  assert.equal(darkSpots(world(() => 0, 15), me, true).dark, 0, 'open ground by day');
  assert.equal(darkSpots(world(() => 0), me, false, () => false).spots, 0, 'what it has not seen is not told');
});
