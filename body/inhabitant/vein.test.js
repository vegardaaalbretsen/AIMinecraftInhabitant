import { test } from 'node:test';
import assert from 'node:assert/strict';
import Vec3 from 'vec3';
import { collectOre, isOreName, oreBlock, splitVein, waterOver } from './vein.js';
import { collectTargets } from './skills.js';

const v = (x, y = 0, z = 0) => new Vec3(x, y, z);

/** Ore in a row: only the first shows, each one mined uncovers the next. Another vein lies apart, in sight. */
function mine({ perCall = 99, stuck = false } = {}) {
  const row = [v(0), v(1), v(2, 1), v(3)]; const other = [v(10)]; const calls = [];
  const bot = { entity: { position: v(-1) }, findBlocks: () => [...row.slice(0, 1), ...other] };
  const collect = async (_b, _n, num, exclude) => { calls.push({ num, exclude }); if (!stuck) row.splice(0, Math.min(num, 1, perCall)); };
  return { bot, row, other, calls, collect };
}

test('without a count it follows the vein as it is uncovered, and leaves other veins', async () => {
  const m = mine();
  assert.deepEqual(await collectOre(m.bot, 'iron', ['iron_ore'], undefined, { collect: m.collect, goTo: async () => {} }), { mined: 4, left_of_vein: 0 });
  assert.equal(m.calls.length, 4);
  assert.deepEqual(m.calls[0].exclude, m.other);
});

test('with a count it stops there and says how much of the vein is left', async () => {
  const m = mine();
  assert.deepEqual(await collectOre(m.bot, 'iron', ['iron_ore'], 1, { collect: m.collect, goTo: async () => {} }), { mined: 1, left_of_vein: 1 });
  assert.equal(m.calls.length, 1);
});

test('it gives up on ore it cannot get at instead of trying for ever', async () => {
  const m = mine({ stuck: true });
  assert.deepEqual(await collectOre(m.bot, 'iron', ['iron_ore'], undefined, { collect: m.collect, goTo: async () => {} }), { mined: 0, left_of_vein: 1 });
  assert.equal(m.calls.length, 1);
});

test('a vein hangs together by corners too; ore apart is another vein', () => {
  const { vein, rest } = splitVein([v(0)], [v(0), v(1, 1, 1), v(2, 2, 2), v(5)]);
  assert.equal(vein.length, 3); assert.equal(rest.length, 1);
  assert.equal(isOreName('deepslate_iron_ore'), true); assert.equal(isOreName('stone'), false);
});

test('it steps up to the hole to see ore that does not show from where it stands', async () => {
  let ore = [v(0), v(1, 1)]; let leaned = false; const walks = [];
  const bot = { entity: { position: v(-3) }, findBlocks: () => ore.filter((p) => p.x === 0 || leaned) };
  const collect = async () => { ore = ore.filter((p) => !(p.x === 0 || leaned)); };
  const goTo = async (_b, x, y, z) => { walks.push([x, y, z]); leaned = true; };
  assert.deepEqual(await collectOre(bot, 'iron', ['iron_ore'], undefined, { collect, goTo }), { mined: 2, left_of_vein: 0 });
  assert.deepEqual(walks[0], [0, 0, 0]);
});

test('asked for diamond or iron, ore in deepslate counts too', () => {
  const bot = { registry: { blocksByName: {}, items: {} } };
  assert.ok(collectTargets(bot, 'diamond').types.includes('deepslate_diamond_ore'));
  assert.ok(collectTargets(bot, 'iron_ore').types.includes('deepslate_iron_ore'));
  assert.ok(collectTargets(bot, 'lapis_lazuli').types.includes('deepslate_lapis_ore'));
  assert.deepEqual(['iron', 'deepslate_gold_ore', 'lapis_lazuli', 'ancient_debris'].map(oreBlock), ['iron_ore', 'gold_ore', 'lapis_ore', 'ancient_debris']);
  assert.deepEqual(collectTargets(bot, 'oak_log').types, ['oak_log']);
});

test('it knows how deep under water ore lies', () => {
  const bot = { blockAt: (p) => ({ name: p.y <= 8 ? 'water' : 'air' }) };
  assert.equal(waterOver(bot, v(0)), 8); assert.equal(waterOver(bot, v(0, 8)), 0);
});

test('what is to be left is neither taken nor gone to, though it is nearer', async () => {
  const m = mine(); await collectOre(m.bot, 'iron', ['iron_ore'], undefined, { collect: async (b, n, num, ex) => { m.calls.push({ num, exclude: ex }); m.other.splice(0, 1); }, goTo: async () => {}, leave: [v(0)] });
  assert.equal(m.calls.length, 1); assert.deepEqual(m.calls[0].exclude, [v(0)]); assert.equal(m.other.length, 0);
});
