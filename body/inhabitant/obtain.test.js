import test from 'node:test';
import assert from 'node:assert/strict';
import { cheapest, waysIn, WAYS_TO, Errand } from './obtain.js';

test('takes the recipe that costs least with what there is', () => {
  const book = { stick: [[{ planks: 2 }, { craftedCount: 4 }], [{ bamboo: 2 }, { craftedCount: 1 }]], planks: [[{ log: 1 }, { craftedCount: 4 }]] };
  const best = (have) => cheapest((n) => book[n] ?? null, (n) => have[n] ?? 0, (n) => ({ log: 2, bamboo: 15 }[n] ?? 60), 'stick').recipe[0];
  assert.deepEqual(best({}), { planks: 2 }); assert.deepEqual(best({ bamboo: 2 }), { bamboo: 2 });
  const packed = { coal: [[{ coal_block: 1 }, { craftedCount: 9 }]], coal_block: [[{ coal: 9 }, { craftedCount: 1 }]] }; const coal = (have) => cheapest((n) => packed[n] ?? null, (n) => have[n] ?? 0, () => 60, 'coal').recipe;
  assert.equal(coal({}), null, 'coal is not got by looking for a block of it'); assert.ok(coal({ coal_block: 1 }));
});

test('goes only the ways it is told, and no further', async () => {
  assert.deepEqual(waysIn('chests, craft'), ['chests', 'craft']); assert.deepEqual(waysIn(undefined), WAYS_TO); assert.deepEqual(waysIn('all'), WAYS_TO);
  const position = { x: 0, y: 64, z: 0, clone() { return { ...this }; } }; const ran = []; const skill = (n) => ({ needs: () => [], run: async () => { ran.push(n); }, done: () => false, timeout_s: 1 });
  const bot = { entity: { position }, inventory: { items: () => [], emptySlotCount: () => 30 }, output: '' };
  const near = { x: 5, y: 64, z: 0, contents: { oak_log: 3 } }; const far = { x: 90, y: 64, z: 0, contents: { oak_log: 3 } }; const SKILLS = { take: skill('take'), collect: skill('collect'), search: skill('search'), hunt: skill('hunt') };
  const e = new Errand(bot, { SKILLS, stores: [near, far], ways: ['chests'], within: 30, recipes: () => null }); assert.equal(e.stores.length, 1); e.price = () => 1;
  assert.equal(await e.get('white_wool', 1), false); assert.deepEqual(ran, []); assert.match(e.words(), /not to go after an animal/);
});
