import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tidyDesign } from './design.js';

test('a window counted from the ground belongs to the storey it is on', async () => {
  const { tidyDesign: tidy } = await import('./design.js'); const w = (sill, more = {}) => tidy({ kind: 'building', floors: 2, wall_height: 5, openings: [{ type: 'window', wall: 'front', at: 3, width: 2, height: 2, sill, ...more }] }).openings[0];
  assert.deepEqual([w(6).floor, w(6).sill], [1, 1]); assert.deepEqual([w(8).floor, w(8).sill], [1, 2]); assert.equal(w(2).floor, undefined); assert.deepEqual([w(2, { floor: 1 }).floor, w(2, { floor: 1 }).sill], [1, 2]);
});
