import { test } from 'node:test';
import assert from 'node:assert/strict';
import Vec3 from 'vec3';
import { bedWays, furnitureOf, overBed, roomFor, roomWords } from './spots.js';
import { doorway, roomPlan, stock } from './closing.js';

const v = (x, y, z) => new Vec3(x, y, z);
/** Ground up to y 63 with a room 5 by 5 on it, 3 high, walls and roof of planks. */
const world = (put = {}, room = true) => (p) => {
  const edge = Math.max(Math.abs(p.x), Math.abs(p.z)); const built = room && ((edge === 3 && p.y >= 64 && p.y <= 66) || (edge <= 3 && p.y === 67)) ? 'oak_planks' : null;
  const name = put[`${p.x},${p.y},${p.z}`] ?? built ?? (p.y > 63 ? 'air' : 'dirt'); return { name, position: p, boundingBox: /air|torch/.test(name) ? 'empty' : 'block', getProperties: () => ({}) };
};
test('a bed has to have the block above both halves free', () => {
  assert.equal(bedWays({ blockAt: world() }, v(0, 64, 0)).length, 4);
  assert.equal(bedWays({ blockAt: world({ '0,65,0': 'stone' }) }, v(0, 64, 0)).length, 0);
  assert.equal(bedWays({ blockAt: world({ '1,65,0': 'stone' }) }, v(0, 64, 0)).length, 3);
  assert.equal(bedWays({ blockAt: world({ '0,65,0': 'glass' }) }, v(0, 64, 0)).length, 4);
  const w = world({ '0,64,0': 'black_bed', '0,64,1': 'black_bed', '0,65,1': 'birch_planks' });
  assert.deepEqual(overBed(w, { x: 0, y: 64, z: 0 }), { name: 'birch_planks', x: 0, y: 65, z: 1 }); assert.equal(overBed(world({ '0,64,0': 'black_bed', '0,64,1': 'black_bed' }), { x: 0, y: 64, z: 0 }), null);
});
test('when a spot is taken it is told where there is room, on the floor and not in the wall', () => {
  const bot = { blockAt: world() }; const s = roomFor(bot, 'black_bed', v(3, 64, 0));
  assert.ok(s.length === 3 && s.every((p) => p.y === 64 && Math.abs(p.x) < 3 && Math.abs(p.z) < 3 && p.roof)); assert.match(roomWords(bot, 'black_bed', v(3, 64, 0)), /has room at 2 64 0 \(under a roof\)/);
  assert.match(roomWords({ blockAt: world(), inhabitant: { known: () => false } }, 'chest', v(3, 64, 0)), /nowhere within 5 blocks/);
});
test('beds, tables and chests are told one by one, a bed once', () => {
  const seen = [['black_bed', 0, 1], ['black_bed', 0, 2], ['crafting_table', 2, 3], ['chest', 1, 4], ['stone', 1, 5], ['chest', -1, 6]].map(([name, x, z]) => ({ name, x, y: 64, z, distance: z }));
  assert.deepEqual(furnitureOf(world({ '0,65,1': 'stone', '0,64,1': 'black_bed', '0,64,2': 'black_bed' }), seen).map((f) => [f.name, !!f.over]), [['black_bed', true], ['crafting_table', false], ['chest', false], ['chest', false]]);
});
test('a room is closed with what stands there: only the gaps count', () => {
  const me = v(0, 64, 0); const size = (o) => ({ width: 1, length: 1, height: 2, down: 0, ...o });
  assert.equal(roomPlan(world({}, false), me, size({})).gaps.length, 9, 'a cell on open ground');
  assert.equal(roomPlan(world({}, false), me, size({ width: 3, length: 3 })).gaps.length, 33);
  const holed = world({ '3,64,0': 'air', '3,65,0': 'air', '0,67,0': 'air' }); const r = roomPlan(holed, me, size({ width: 5, length: 5, height: 3 })); assert.equal(r.gaps.length, 3); assert.equal(r.floor, 25);
  assert.equal(`${doorway(r, me, 'east', holed)}`, '(3, 64, 0)'); assert.equal(doorway(r, me, 'west', holed), null);
  const deep = roomPlan(world({}, false), me, size({ width: 2, length: 2, down: 2 })); assert.equal(deep.dig.length, 8); assert.equal(deep.gaps.length, 4, 'only its roof');
  assert.deepEqual(stock({ cobblestone: 5, oak_planks: 3, stick: 9 }, null), { usable: ['cobblestone', 'oak_planks'], count: 8 }); assert.equal(stock({ cobblestone: 5, oak_planks: 3 }, 'oak_planks').count, 3);
});
