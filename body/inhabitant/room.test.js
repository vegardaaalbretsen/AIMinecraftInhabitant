import { test } from 'node:test';
import assert from 'node:assert/strict';
import { roomAround } from './room.js';

/** Flat ground with its top block at y 63; what is put in it is remembered. */
const world = (put) => (p) => { const name = put[`${p.x},${p.y},${p.z}`] ?? (p.y > 63 ? 'air' : 'dirt'); return { name, boundingBox: /air|torch/.test(name) ? 'empty' : 'block' }; };
const bed = { x: 0, y: 64, z: 0 };
/** Walls from -2 to 2 in both directions, two high, with a flat roof. */
function box(more = {}) {
  const put = { '0,64,0': 'red_bed', '0,64,1': 'red_bed' };
  for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) { put[`${x},66,${z}`] = 'stone'; if (Math.abs(x) === 2 || Math.abs(z) === 2) for (const y of [64, 65]) put[`${x},${y},${z}`] = 'stone'; }
  return { ...put, ...more };
}

test('a bed in the open is told as that: no roof, and which sides one can walk in from', () => {
  const r = roomAround(world({ '0,64,0': 'red_bed', '0,64,1': 'red_bed', '-3,64,0': 'dirt', '4,64,0': 'chest' }), bed, [{ x: 4, y: 64, z: 0 }]);
  assert.equal(r.closed, false); assert.equal(r.roof, false);
  assert.deepEqual(r.open_sides, ['north', 'south']);
  assert.deepEqual(r.outside, [{ block: 'chest', x: 4, y: 64, z: 0, covered: false }]);
});

test('a closed room is told with its size, its walls, its door and what stands in it and outside', () => {
  const put = box({ '0,64,-2': 'oak_door', '0,65,-2': 'oak_door', '1,64,1': 'chest', '5,64,0': 'furnace' });
  const r = roomAround(world(put), bed, [{ x: 1, y: 64, z: 1 }, { x: 5, y: 64, z: 0 }]);
  assert.equal(r.closed, true); assert.equal(r.door, true); assert.equal(r.floor, 8);
  assert.deepEqual(r.inside.map((i) => i.block), ['chest']); assert.deepEqual(r.outside.map((i) => i.block), ['furnace']);
  assert.deepEqual(Object.keys(r.walls), ['stone']);
});

test('one missing block in wall or roof makes it open', () => {
  assert.equal(roomAround(world(box({ '2,65,0': 'air' })), bed).closed, false);
  assert.equal(roomAround(world(box({ '1,66,1': 'air' })), bed).closed, false);
  assert.equal(roomAround(world(box()), bed).closed, true);
});

test('a bed that is gone, or out of sight, is not described', () => {
  assert.deepEqual(roomAround(world({}), bed), { loaded: true, gone: true });
  assert.deepEqual(roomAround(() => null, bed), { loaded: false });
});
