import { test } from 'node:test';
import assert from 'node:assert/strict';
import Vec3 from 'vec3';
import { route, graded, deck, widened } from './pathway.js';
import { bank } from './fishing.js';
test('a way goes round what is built and round a drop, and climbs one at a time', () => {
  const top = (x, z) => (x === 5 && z > -4 && z < 9 ? null : { y: 64 + (x > 8 ? 4 : 0), wet: false }); const r = route(top, { x: 0, y: 64, z: 0 }, { x: 14, y: 68, z: 0 });
  assert.ok(r && r.every((c) => c.x !== 5 || c.z <= -4)); const g = graded(r); assert.ok(g.every((c, i) => !i || Math.abs(c.h - g[i - 1].h) <= 1)); assert.equal(route(() => null, { x: 0, y: 1, z: 0 }, { x: 3, y: 1, z: 0 }), null);
});
test('over water it stays at the top, and a bridge is one even deck without a gap', () => {
  const g = graded([64, 63, 63, 63, 64].map((y, i) => ({ x: i, z: 0, y, wet: y === 63 }))); assert.ok(g.every((c) => !c.wet || c.h >= 63));
  const d = deck({ x: 0, y: 70, z: 0 }, { x: 10, y: 74, z: 4 }); assert.ok(d.every((c, i) => !i || Math.abs(c.x - d[i - 1].x) + Math.abs(c.z - d[i - 1].z) === 1)); assert.deepEqual([d[0].h, d.at(-1).h], [70, 74]);
  assert.deepEqual(widened(d.slice(0, 1).concat({ x: 1, z: 0, h: 70 }), 2)[0].cells, [{ x: 0, z: 0 }, { x: 0, z: 1 }]);
});
test('it fishes from dry ground beside open water, and not in a puddle', () => {
  const at = (n) => (p) => { const b = p.y < 63 ? 'stone' : p.y === 63 ? (p.x >= 0 && p.x < n && p.z >= 0 && p.z < n ? 'water' : 'grass_block') : 'air'; return { name: b, boundingBox: /air|water/.test(b) ? 'empty' : 'block' }; };
  const w = (n) => Array.from({ length: n * n }, (_, i) => new Vec3(i % n, 63, Math.floor(i / n))); const b = bank(at(6), w(6), new Vec3(-4, 64, 3)); assert.ok(b && at(6)(b.stand.offset(0, -1, 0)).name === 'grass_block'); assert.equal(bank(at(2), w(2), new Vec3(-4, 64, 1)), null);
});
