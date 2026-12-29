import { test } from 'node:test';
import assert from 'node:assert/strict';
import Vec3 from 'vec3';
import { fell, isTrunk } from './tree.js';

/** Trees of `logs` blocks each, 10 blocks apart; only the lowest log of each shows, as leaves hide the rest. */
function wood(trees, leaves = true) {
  const have = { spruce_log: 0 };
  const bot = { entity: { position: new Vec3(-2, 0, 0) }, inventory: { items: () => [{ name: 'spruce_log', count: have.spruce_log }] },
    findBlocks: () => trees.flatMap((t, i) => (t.length ? [new Vec3(i * 10, t[0], 0)] : [])), blockAt: (p) => ({ name: leaves && p.y > 2 ? 'spruce_leaves' : 'air' }) };
  const whole = async () => { const t = trees.find((x) => x.length); const mined = t.length; have.spruce_log += mined; t.length = 0; return { mined, left_of_vein: 0 }; };
  return { bot, whole, have };
}
test('a tree is taken whole, and another when that was not enough', async () => {
  const a = wood([[0, 1, 2, 3, 4], [0, 1, 2, 3, 4], [0, 1, 2]]);
  assert.equal((await fell(a.bot, 'spruce_log', 2, a)).trees, 1); assert.equal(a.have.spruce_log, 5);
  const b = wood([[0, 1, 2, 3, 4], [0, 1, 2, 3, 4], [0, 1, 2]]); assert.equal((await fell(b.bot, 'spruce_log', 8, b)).trees, 2); assert.equal(b.have.spruce_log, 10);
});
test('a wall of logs is no tree: one log at a time', async () => {
  const a = wood([[0, 1, 2, 3, 4]], false); const asked = [];
  await fell(a.bot, 'spruce_log', 2, { ...a, collect: async (_b, _n, n) => asked.push(n) }); assert.deepEqual(asked, [1]); assert.equal(a.have.spruce_log, 0);
  assert.equal(isTrunk('spruce_log'), true); assert.equal(isTrunk('stripped_spruce_log'), false); assert.equal(isTrunk('spruce_planks'), false);
});

test('the posts of a house are left, and what is a tree beside it is taken', async () => {
  const at = { '0,0,0': 'spruce_log', '0,1,0': 'spruce_log', '1,1,0': 'spruce_planks', '9,0,0': 'spruce_log' }; const asked = [];
  const bot = { entity: { position: new Vec3(-2, 0, 0) }, inventory: { items: () => [] }, output: '', findBlocks: () => Object.entries(at).filter(([, n]) => n === 'spruce_log').map(([k]) => new Vec3(...k.split(',').map(Number))), blockAt: (p) => ({ name: at[`${p.x},${p.y},${p.z}`] ?? 'air' }) };
  const collect = async (_b, _n, _c, skip) => { asked.push(skip.map(String)); delete at['9,0,0']; };
  const r = await fell(bot, 'spruce_log', 4, { collect }); assert.deepEqual(asked, [['(0, 0, 0)', '(0, 1, 0)']]); assert.match(r.told, /part of something somebody built/);
  asked.length = 0; await fell(bot, 'spruce_log', 4, { collect }); assert.deepEqual(asked, []);
});

test('a search for wood passes a building by and sees the tree behind it', async () => {
  const { inSight } = await import('./search.js'); const at = { '0,0,0': 'spruce_log', '0,1,0': 'spruce_log', '1,1,0': 'spruce_planks', '9,0,0': 'spruce_log' };
  const bot = { entity: { position: new Vec3(-2, 0, 0) }, entities: {}, registry: { blocksByName: { spruce_log: {} } }, findBlocks: ({ matching }) => Object.entries(at).filter(([, name]) => matching({ name })).map(([k]) => new Vec3(...k.split(',').map(Number))), blockAt: (p) => ({ name: at[`${p.x},${p.y},${p.z}`] ?? 'air' }) };
  assert.deepEqual(inSight(bot, 'spruce_log'), { x: 9, y: 0, z: 0 }); assert.deepEqual(inSight(bot, 'log'), { x: 9, y: 0, z: 0 }); delete at['9,0,0']; assert.equal(inSight(bot, 'spruce_log'), null);
});

test('a bare post in a stone wall is built, a trunk with leaves that somebody climbed beside is not', async () => {
  const { isBuiltIn } = await import('./tree.js'); const at = { '0,0,0': 'oak_log', '1,0,0': 'cobblestone' }; const bot = { blockAt: (p) => ({ name: at[`${p.x},${p.y},${p.z}`] ?? 'air' }) };
  assert.equal(isBuiltIn(bot, new Vec3(0, 0, 0)), true); at['0,3,0'] = 'oak_leaves'; assert.equal(isBuiltIn(bot, new Vec3(0, 0, 0)), false);
});

test('what of a design does not stand is told with the reason', async () => {
  const { notPlaced } = await import('./build/builder.js'); const l = (y) => ({ x: 1, y, z: 2, block: 'ladder', part: 'way up' });
  assert.equal(notPlaced([], []), null);
  assert.match(notPlaced([l(3), l(4)], [3, 4].map((y) => ({ x: 1, y, z: 2, block: 'ladder', why: `Nothing to place the ladder against at (1, ${y}, 2) the way the design wants it.` }))), /2 ladder \(way up\) at 1 3 2, 1 4 2: Nothing to place the ladder against there the way the design wants it\. Building/);
});

test('loose logs are looked at anew after each: posts that come in sight on the way are left', async () => {
  const at = { '0,0,0': 'oak_log', '0,0,3': 'oak_log' }; let n = 0; const skips = [];
  const bot = { entity: { position: new Vec3(0, 0, -2) }, inventory: { items: () => [{ name: 'oak_log', count: n }] }, output: '', findBlocks: () => Object.entries(at).filter(([, v]) => v === 'oak_log').map(([k]) => new Vec3(...k.split(',').map(Number))), blockAt: (p) => ({ name: at[`${p.x},${p.y},${p.z}`] ?? 'air' }) };
  const collect = async (_b, _n, c, skip) => { assert.equal(c, 1); skips.push(skip.length); const k = Object.keys(at).find((x) => at[x] === 'oak_log' && !skip.some((s) => `${s.x},${s.y},${s.z}` === x)); delete at[k]; n++; if (n === 1) { at['30,0,0'] = 'oak_log'; at['31,0,0'] = 'oak_planks'; } };
  await fell(bot, 'oak_log', 20, { collect }); assert.equal(n, 2); assert.equal(at['30,0,0'], 'oak_log'); assert.deepEqual(skips, [0, 1]);
});
