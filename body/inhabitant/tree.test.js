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
test('a wall of logs is no tree: only as many as were asked for', async () => {
  const a = wood([[0, 1, 2, 3, 4]], false); const asked = [];
  await fell(a.bot, 'spruce_log', 2, { ...a, collect: async (_b, _n, n) => asked.push(n) }); assert.deepEqual(asked, [2]); assert.equal(a.have.spruce_log, 0);
  assert.equal(isTrunk('spruce_log'), true); assert.equal(isTrunk('stripped_spruce_log'), false); assert.equal(isTrunk('spruce_planks'), false);
});

test('the posts of a house are left, and what is a tree beside it is taken', async () => {
  const at = { '0,0,0': 'spruce_log', '0,1,0': 'spruce_log', '1,1,0': 'spruce_planks', '9,0,0': 'spruce_log' }; const asked = [];
  const bot = { entity: { position: new Vec3(-2, 0, 0) }, inventory: { items: () => [] }, output: '', findBlocks: () => Object.entries(at).filter(([, n]) => n === 'spruce_log').map(([k]) => new Vec3(...k.split(',').map(Number))), blockAt: (p) => ({ name: at[`${p.x},${p.y},${p.z}`] ?? 'air' }) };
  const collect = async (_b, _n, _c, skip) => { asked.push(skip.map(String)); delete at['9,0,0']; };
  const r = await fell(bot, 'spruce_log', 4, { collect }); assert.deepEqual(asked, [['(0, 0, 0)', '(0, 1, 0)']]); assert.match(r.told, /part of something somebody built/);
  asked.length = 0; await fell(bot, 'spruce_log', 4, { collect }); assert.deepEqual(asked, []);
});
