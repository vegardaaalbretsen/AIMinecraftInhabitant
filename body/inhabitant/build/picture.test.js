import { test } from 'node:test';
import assert from 'node:assert/strict';
import { picture } from './picture.js';
import { blockInfo } from './info.js';

const info = blockInfo('1.21.11');
const hut = { kind: 'building', purpose: 'a test', footprint: { shape: 'rect', width: 7, depth: 6 }, floors: 2, wall_height: 3, roof: { shape: 'flat', battlements: false }, roof_access: false, inner_access: { type: 'ladder' },
  materials: { walls: 'stone', floor: 'oak_planks', foundation: 'stone', roof: 'stone', window: 'glass', door: 'oak_door' }, symmetry: 'none', openings: [{ type: 'door', wall: 'front', at: 'center' }], decoration: [], contents: [{ block: 'torch', at: [1, 1] }, { block: 'chest', at: [5, 1] }] };

test('a drawing is seen from above, from the front, from the side and cut through, and one can walk to every floor', () => {
  const p = picture(hut, info); assert.deepEqual(p.questions, []); assert.equal(p.shut, false);
  assert.match(p.picture, /From above.*\n(\|.{7}\|\n){5}\|SSSDSSS\|/); assert.match(p.picture, /\|Si\.\.\.CS\|/); assert.match(p.picture, /at up 0 there are \d+ places to stand, and all of them can be walked to/); assert.match(p.picture, /at up 4 there are \d+ places to stand, and all/); assert.match(p.picture, /where no light in the drawing reaches/);
});
test('a window drawn over the door shuts it, and a stair of its own leads up', () => {
  const shut = picture({ ...hut, openings: [...hut.openings, { type: 'window', wall: 'front', at: 'center', width: 3, height: 2, sill: 1 }] }, info); assert.match(shut.questions[0], /window on the front wall is drawn over the door at \[2, 0\]|window on the front wall is drawn over the door at \[3, 0\]/);
  const step = picture({ ...hut, details: [{ block: 'stone', from: [3, 1, -1], to: [3, 2, -1], what: 'a pillar' }] }, info); assert.equal(step.shut, true); assert.match(step.picture, /NONE of them can be walked to.*Right by the door stand: stone at \[3, 1, -1\] \(a pillar\)/);
  assert.match(picture({ ...hut, details: [{ block: 'glass', from: [2, 1, 0], to: [4, 2, 0], what: 'glass' }] }, info).questions[0], /"glass".*drawn over the door/);
  const stair = [1, 2, 3, 4].map((i) => ({ block: 'oak_stairs', from: [i, i, 4], facing: 'right' })); const own = { ...hut, inner_access: { type: 'own' }, contents: [], details: [...stair, { block: 'air', from: [1, 4, 4], to: [3, 4, 4] }, { block: 'air', from: [2, 5, 4], to: [4, 7, 4] }] };
  assert.match(picture(own, info).picture, /at up 4 there are \d+ places to stand, and all of them/);
  assert.match(picture({ ...hut, contents: undefined }, info).questions[0], /What stands in it/);
});

test('a drawing says where a ladder has nothing to hang on, and where a wall is not whole', () => {
  assert.doesNotMatch(picture(hut, info).picture, /not whole/); const line = { block: 'oak_slab', from: [0, 3, 5], to: [6, 3, 5], what: 'a ledge' };
  const p = picture({ ...hut, details: [line] }, info); assert.match(p.questions[0], /ladder does not hold at up 3: .*oak_slab \(a ledge\)/); assert.match(p.picture, /7 oak_slab \(a ledge\) stand IN the wall at up 3/);
  const front = picture({ ...hut, details: [{ ...line, from: [0, 3, 0], to: [6, 3, 0] }] }, info); assert.deepEqual(front.questions, []); assert.match(front.picture, /The roof begins at up 8/);
});
