import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lookRound } from './house.js';

/** A hut 5 by 5 with a doorway in the north wall. */
function hut(change = {}) {
  const w = {}; for (let x = 0; x < 5; x++) for (let z = 0; z < 5; z++) for (let y = -1; y < 4; y++) if (y === -1 || y === 3 || x === 0 || x === 4 || z === 0 || z === 4) w[`${x},${y},${z}`] = 'cobblestone';
  delete w['2,0,0']; delete w['2,1,0']; Object.assign(w, change);
  const built = (x, y, z) => w[`${x},${y},${z}`] === 'cobblestone' && y >= 0;
  return lookRound((p) => { const n = w[`${p.x},${p.y},${p.z}`]; const [name, open] = (n ?? 'air').split('|'); return { name, boundingBox: name === 'air' ? 'empty' : 'block', getProperties: () => ({ open: open === 'open' }) }; }, { x: 2, y: 0, z: 2 }, built);
}
test('a doorway without a door is the way in that is to be shut, and nothing else is', () => {
  const r = hut(); assert.equal(r.open, true); assert.deepEqual(r.ways, [{ x: 2, y: 0, z: 0 }, { x: 2, y: 1, z: 0 }]);
});
test('a shut door makes the house a shelter, an open one is told as one', () => {
  const shut = hut({ '2,0,0': 'oak_door', '2,1,0': 'oak_door' }); assert.equal(shut.open, false); assert.equal(shut.doors.length, 0);
  const open = hut({ '2,0,0': 'oak_door|open', '2,1,0': 'oak_door|open' }); assert.equal(open.open, false); assert.deepEqual(open.doors, [{ x: 2, y: 0, z: 0 }]);
});
