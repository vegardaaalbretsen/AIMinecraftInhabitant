import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import Vec3 from 'vec3';
import { groups, shapeOf, barePillars, installLeftovers, leftoversTold } from './leftovers.js';

const world = () => { const w = new Map(); return { w, set: (x, y, z, name) => w.set(`${x},${y},${z}`, name), at: (p) => { const name = p.y < 64 ? 'grass_block' : w.get(`${p.x},${p.y},${p.z}`); return { name: name ?? 'air', boundingBox: name ? 'block' : 'empty', position: p }; } }; };

test('blocks that touch are one thing, and it is told what it looks like', () => {
  const g = groups([{ x: 0, y: 64, z: 0, block: 'dirt' }, { x: 0, y: 65, z: 0, block: 'dirt' }, { x: 9, y: 64, z: 0, block: 'dirt' }]); assert.equal(g.length, 2);
  assert.deepEqual(shapeOf(g[0]), { shape: 'a pillar 2 high', blocks: 2, of: 'dirt', x: 0, y: 64, z: 0 }); assert.equal(shapeOf(g[1]).shape, 'a single block');
});
test('a bare pillar is noticed; a post with a roof on it and a wall are not', () => {
  const { set, at } = world(); for (let y = 64; y < 69; y++) { set(0, y, 0, 'dirt'); set(5, y, 0, 'cobblestone'); set(9, y, 0, 'cobblestone'); set(10, y, 0, 'cobblestone'); } set(5, 69, 0, 'oak_planks');
  const p = barePillars(at, [0, 5, 9, 10].map((x) => ({ name: at(new Vec3(x, 68, 0)).name, x, y: 68, z: 0 }))); assert.equal(p.length, 1); assert.equal(p[0].length, 5); assert.equal(p[0][0].x, 0);
});
test('it knows what it left standing until it is gone, and not what it placed to be there', () => {
  const { w, set, at } = world(); const bot = new EventEmitter(); bot.blockAt = at; bot.entity = { position: new Vec3(3, 64, 0) }; installLeftovers(bot);
  const put = (x, y, name = 'cobblestone') => { set(x, y, 0, name); bot.emit('blockPlaced', null, at(new Vec3(x, y, 0))); };
  for (let y = 64; y < 68; y++) put(0, y); put(1, 64, 'oak_planks'); bot.inhabitant.doing = 'place'; put(20, 64); bot.inhabitant.doing = null;
  const t = leftoversTold(bot); assert.equal(t.total, 1); assert.deepEqual([t.list[0].shape, t.list[0].own, t.near_blocks], ['a pillar 4 high', true, 4]); assert.equal(bot.inhabitant.leftovers.since(0).length, 1);
  for (let y = 64; y < 67; y++) w.delete(`0,${y},0`); assert.equal(leftoversTold(bot).blocks, 1);
});

test('a hole in its own building is noticed until it is filled, no path leads through a wall, and it knows that it is indoors', async () => {
  const { w, set, at } = world(); const bot = new EventEmitter(); bot.blockAt = at; bot.entity = { position: new Vec3(2.5, 64, 2.5) }; installLeftovers(bot); const l = bot.inhabitant.leftovers;
  for (let x = 0; x <= 4; x++) for (let z = 0; z <= 4; z++) for (let y = 64; y <= 67; y++) if (y === 67 || x % 4 === 0 || z % 4 === 0) { set(x, y, z, 'cobblestone'); l.keep({ x, y, z, block: 'cobblestone' }); }
  assert.equal(l.indoors(), true); assert.deepEqual(l.gone(), []); const wall = at(new Vec3(0, 64, 2)); assert.equal(l.isBuilt(wall), true); assert.equal(l.isBuilt(at(new Vec3(9, 63, 9))), false);
  const pf = (await import('mineflayer-pathfinder')).default; const m = Object.create(pf.Movements.prototype); m.bot = bot; m.canDig = true; assert.equal(m.safeToBreak(wall), false);
  w.delete('0,64,2'); assert.deepEqual(l.gone().map((g) => [g.x, g.y, g.z, g.block]), [[0, 64, 2, 'cobblestone']]); bot.entity.position = new Vec3(20, 64, 20); assert.equal(l.indoors(), false);
});

test('what an old drawing had there and is gone is let go of; what stands stays its own', () => {
  const { w, set, at } = world(); const bot = new EventEmitter(); bot.blockAt = at; bot.entity = { position: new Vec3(0, 64, 0) }; installLeftovers(bot); const l = bot.inhabitant.leftovers;
  for (const x of [0, 1, 9]) { set(x, 64, 0, 'oak_planks'); l.keep({ x, y: 64, z: 0, block: 'oak_planks' }); } w.delete('0,64,0'); w.delete('9,64,0'); assert.equal(l.gone().length, 2);
  const seen = bot.blockAt; bot.blockAt = (p) => (p.x === 3 && p.y === 64 && p.z === 0 ? { name: 'wildflowers', boundingBox: 'empty', position: p } : seen(p)); l.keep({ x: 3, y: 64, z: 0, block: 'wildflowers' }); assert.equal(l.gone().length, 2, 'a flower that stands is not gone');
  assert.equal(l.forget((c) => c.x < 5), 1); assert.deepEqual(l.gone().map((g) => g.x), [9]); assert.equal(l.isOwn(at(new Vec3(1, 64, 0))), true);
});
