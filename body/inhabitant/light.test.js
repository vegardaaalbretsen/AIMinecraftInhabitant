import { test } from 'node:test';
import assert from 'node:assert/strict';
import { darkSpots, glow } from './light.js';

const world = (light, sky = 0) => (p) => (p.y > 63 ? { name: 'air', boundingBox: 'empty', light: light(p), skyLight: sky } : { name: 'stone', boundingBox: 'block' });
const me = { x: 0, y: 64, z: 0 };
test('creatures come out where no light reaches, and nowhere else', () => {
  const lit = darkSpots(world(() => 5), me, false); assert.ok(lit.spots > 200); assert.equal(lit.dark, 0);
  const half = darkSpots(world((p) => (p.x > 3 ? 0 : 7)), me, false); assert.ok(half.dark > 50); assert.equal(half.nearest.x, 4);
  assert.ok(darkSpots(world(() => 0, 15), me, false).dark > 200, 'open ground at night');
  assert.equal(darkSpots(world(() => 0, 15), me, true).dark, 0, 'open ground by day');
  assert.equal(darkSpots(world(() => 0), me, false, () => false).spots, 0, 'what it has not seen is not told');
});
test('a torch lights what is open round it, not what is behind a wall, and a fire that is out lights nothing', () => {
  const cave = (name, lit) => (p) => (p.x === 0 && p.y === 64 && p.z === 0 ? { name, boundingBox: 'empty', getProperties: () => ({ lit }) } : p.y === 64 && p.x < 5 && p.z === 0 ? { name: 'air', boundingBox: 'empty' } : { name: 'stone', boundingBox: 'block' });
  const g = glow(cave('torch'), [me]); assert.equal(g({ x: 4, y: 64, z: 0 }), 10); assert.equal(g({ x: 6, y: 64, z: 0 }), 0); assert.equal(g({ x: -14, y: 64, z: 0 }), 0);
  assert.equal(glow(cave('campfire', false), [me])({ x: 1, y: 64, z: 0 }), 0);
});
