import { test } from 'node:test';
import assert from 'node:assert/strict';
import Vec3 from 'vec3';
import { GROWING, rows, watered } from './growing.js';
import { ANY, evaluateFinish, tally } from '../../mind/finish.js';
import { lacking } from './helpers.js';
import { unknownNames } from './names.js';

const world = (put = {}) => (p) => { const name = put[`${p.x},${p.y},${p.z}`] ?? (p.y > 63 ? 'air' : 'grass_block'); return { name, position: p, boundingBox: /air|water|grass$|wheat/.test(name) ? 'empty' : 'block', getProperties: () => ({ age: 3 }) }; };
test('a bed is walked row by row, and leaves out what cannot be tilled', () => {
  const r = rows(world({ '1,63,0': 'stone', '0,64,1': 'short_grass' }), { x: 0, y: 64, z: 0, width: 3, length: 2 });
  assert.deepEqual(r.map((p) => [p.x, p.y, p.z]), [[0, 63, 0], [2, 63, 0], [2, 63, 1], [1, 63, 1], [0, 63, 1]]);
  assert.equal(watered(world({ '4,63,0': 'water' }), new Vec3(0, 63, 0)), true); assert.equal(watered(world({ '5,63,0': 'water' }), new Vec3(0, 63, 0)), false);
});
test('what is not ripe is left, and it is told how far it is', () => {
  const at = world({ '2,64,0': 'wheat' }); const bot = { findBlocks: () => [new Vec3(2, 64, 0)], blockAt: at };
  assert.match(GROWING.harvest.needs(bot, {})[0], /furthest grown of the 1 plants it sees is at 43 of 100/);
  assert.match(GROWING.lure.needs({ inventory: { items: () => [] }, entities: {}, entity: { position: new Vec3(0, 64, 0) } }, { animal: 'wolf' })[0], /follows food/);
});
test('any wool is wool, and any bed a bed', () => {
  assert.equal(tally({ white_wool: 2, black_wool: 1, wool: 9 }, 'wool'), 3); assert.equal(tally({ cobblestone: 4, stone: 1 }, 'stone'), 1); assert.ok(!ANY.test('stone'));
  assert.equal(evaluateFinish({ kind: 'has_item', item: 'wool', count: 3 }, { inventory: { white_wool: 2, black_wool: 1 } }).done, true);
  assert.equal(evaluateFinish({ kind: 'block_near', block: 'bed', x: 0, y: 64, z: 0, radius: 3 }, { blocks: { black_bed: { nearest: { x: 1, y: 64, z: 0 } } } }).done, true);
  const reg = { itemsByName: { white_wool: 1, black_bed: 1, stone_pickaxe: 1 }, blocksByName: {} }; assert.deepEqual(unknownNames(reg, { items: ['wool', 'bed'] }), []); assert.equal(unknownNames(reg, { items: ['pickaxe'] })[0].close[0], 'stone_pickaxe');
});
test('a craft that cannot be made says what is lacking', () => {
  assert.equal(lacking([[{ oak_planks: 3, stick: 2 }, { craftedCount: 1 }], [{ birch_planks: 3, stick: 2 }, { craftedCount: 1 }]], { birch_planks: 4 }, 'wooden_pickaxe'), '2 stick more for wooden_pickaxe: it takes 3 birch_planks, 2 stick');
});

test('a bed is told by its wool, with the dye as the other way, and by the dye when there is a bed to colour', () => {
  const all = [[{ red_dye: 1, black_bed: 1 }, {}], [{ red_dye: 1, white_bed: 1 }, {}], [{ red_wool: 3, oak_planks: 3 }, {}]];
  assert.equal(lacking(all, { red_dye: 1, oak_planks: 9 }, 'red_bed'), '3 red_wool more for red_bed: it takes 3 red_wool, 3 oak_planks. Or red_dye on a bed of any other colour');
  assert.match(lacking(all, { white_bed: 1, oak_planks: 9 }, 'red_bed'), /^1 red_dye more for red_bed: it takes 1 red_dye, 1 white_bed/);
});
