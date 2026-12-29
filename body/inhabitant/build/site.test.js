import { test } from 'node:test';
import assert from 'node:assert/strict';
import { siteWork, plotFor } from './site.js';
import { othersWalls, theirsInWay } from './neighbours.js';

const world = (put = {}) => ({ blockAt: (p) => { const name = put[`${p.x},${p.y},${p.z}`] ?? (p.y > 64 ? 'air' : 'dirt'); return { name, position: p, boundingBox: /air|water|grass$/.test(name) ? 'empty' : 'block' }; } });
const plot = { x0: 0, x1: 9, z0: 0, z1: 9, y: 64 };

test('a bare level plot asks for nothing', () => { const w = siteWork(world({ '3,65,3': 'short_grass' }), plot); assert.deepEqual([w.above, w.holes], [[], []]); });

test('pillars, trees and loose blocks come off, furniture and worked blocks stay', () => {
  const w = siteWork(world({ '1,65,1': 'cobblestone', '1,66,1': 'dirt', '4,65,4': 'oak_log', '4,80,4': 'oak_log', '4,81,4': 'oak_leaves', '5,65,5': 'chest', '6,65,5': 'oak_planks', '20,65,5': 'dirt' }), plot);
  assert.equal(w.above.length, 4); assert.deepEqual(w.kept, { chest: 1, oak_planks: 1 });
});

test('a hollow is filled from the bottom, a shaft gets a lid', () => {
  const air = {}; for (const y of [64, 63]) air[`2,${y},2`] = 'air'; for (let y = 64; y > 50; y--) air[`7,${y},7`] = 'air';
  assert.deepEqual(siteWork(world(air), plot).holes, [{ x: 2, y: 63, z: 2 }, { x: 2, y: 64, z: 2 }, { x: 7, y: 64, z: 7 }]);
});

test('a plot can be named by its corner', () => assert.deepEqual(plotFor(null, { x: 5, y: 64, z: 6, width: 3, length: 4 }), { x0: 5, x1: 7, z0: 6, z1: 9, y: 64 }));

test("a neighbour's wall stays, stone and all, and it is told whose ground that is; its own old walls and loose stone come off", () => {
  const put = { '1,65,1': 'cobblestone' }; for (let x = 0; x < 10; x++) { for (const y of [65, 66]) put[`${x},${y},9`] = 'cobblestone'; for (const y of [67, 68]) put[`${x},${y},9`] = 'oak_planks'; }
  const w = siteWork(world(put), plot); assert.deepEqual(w.above, [{ x: 1, y: 65, z: 1 }]); assert.equal(w.kept.cobblestone, 20); assert.equal(w.others.count, 40); assert.deepEqual(w.others.z, [9, 9]); assert.equal(siteWork(world(put), { ...plot, agreed: true }).above.length, 41);
  const o = othersWalls(world(put), plot); const wants = (block, z) => ({ blocks: [{ x: 3, y: 65, z, block, props: {} }], air: [{ x: 4, y: 65, z }] }); assert.deepEqual([theirsInWay(world(put), wants('oak_planks', 9), o), theirsInWay(world(put), wants('cobblestone', 9), o), theirsInWay(world(put), wants('oak_planks', 5), o)], [2, 1, 0]);
  const mine = { ...world(put), inhabitant: { leftovers: { isOwn: () => true } } }; assert.equal(siteWork(mine, plot).others, undefined); assert.equal(siteWork(mine, plot).above.length, 21);
});

test('a plot cleared again keeps what stands of its own building where the design has it', () => {
  const put = { '3,65,3': 'cobblestone', '3,66,3': 'cobblestone', '5,65,5': 'cobblestone' }; const want = new Map([['3,65,3', { block: 'cobblestone', props: {} }], ['3,66,3', { block: 'oak_planks', props: {} }]]);
  const w = siteWork(world(put), { ...plot, want }); assert.deepEqual(w.above.map((b) => `${b.x},${b.y},${b.z}`), ['3,66,3', '5,65,5']); assert.equal(w.right, 1);
});
