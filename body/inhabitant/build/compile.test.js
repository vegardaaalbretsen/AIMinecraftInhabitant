import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, frame } from './compile.js';
import { checkDesign, tidyDesign } from './design.js';
import { blockInfo } from './info.js';

const info = blockInfo('1.21.11');
const at = { x: 100, y: 64, z: 200, facing: 'south' };
// A test design, not anybody's taste: every value is written out because the builder takes no defaults.
const cabin = {
  kind: 'building', purpose: 'a test cabin', footprint: { shape: 'rect', width: 7, depth: 5 }, floors: 1, wall_height: 3,
  roof: { shape: 'gable', overhang: 1, ridge: 'side_to_side' },
  materials: { walls: 'oak_planks', corners: 'oak_log', floor: 'spruce_planks', foundation: 'cobblestone', roof: 'spruce_stairs', roof_ridge: 'spruce_slab', window: 'glass_pane', door: 'oak_door' },
  symmetry: 'left_right',
  openings: [{ type: 'door', wall: 'front', at: 'center' }, { type: 'window', wall: 'front', at: 0, width: 1, height: 1, sill: 2 }],
  decoration: [],
};
const at3 = (plan, x, y, z) => plan.blocks.find((b) => b.x === x && b.y === y && b.z === z);

test('the same design at the same place always gives the same blocks', () => {
  assert.deepEqual(compile(cabin, at, info), compile(structuredClone(cabin), { ...at }, info));
});

test('a cabin: walls, corner logs, a door facing in, mirrored windows, a gable roof with stairs facing up the slope', () => {
  const p = compile(cabin, at, info);
  assert.deepEqual(p.questions, []);
  const fr = frame(at);
  // front-left corner post, a log standing up
  const corner = at3(p, ...Object.values(fr.world(0, 1, 0)));
  assert.equal(corner.block, 'oak_log'); assert.equal(corner.props.axis, 'y');
  // the door in the middle of the front wall faces into the house (north, since the front faces south)
  const door = p.blocks.find((b) => b.block === 'oak_door' && !b.auto);
  assert.deepEqual({ ...fr.world(3, 1, 0) }, { x: door.x, y: door.y, z: door.z });
  assert.equal(door.props.facing, 'north');
  assert.ok(p.blocks.some((b) => b.block === 'oak_door' && b.auto && b.props.half === 'upper'));
  // the window at the left end is mirrored to the right end
  assert.equal(p.blocks.filter((b) => b.block === 'glass_pane').length, 2);
  // roof: stairs on the front slope face back (up the slope, north), on the back slope face front (south)
  const front = p.blocks.filter((b) => b.part === 'the front slope of the roof');
  const back = p.blocks.filter((b) => b.part === 'the back slope of the roof');
  assert.ok(front.length && front.every((b) => b.props.facing === 'north' && b.block === 'spruce_stairs'));
  assert.ok(back.length && back.every((b) => b.props.facing === 'south'));
  assert.ok(p.blocks.some((b) => b.part === 'the ridge of the roof' && b.block === 'spruce_slab' && b.props.type === 'bottom'));
  assert.ok(p.blocks.some((b) => b.part === 'the gable end under the roof'));
  // the eaves hang one block past the walls
  const zs = p.blocks.filter((b) => b.phase === 5).map((b) => b.z);
  // the front faces south, so the front wall is at z = at.z and the house runs north to at.z - 4
  assert.equal(Math.max(...zs), at.z + 1);
  assert.equal(Math.min(...zs), at.z - 5);
});

test('turning the building turns every direction with it', () => {
  const s = compile(cabin, at, info); const e = compile(cabin, { ...at, facing: 'east' }, info);
  assert.equal(s.blocks.length, e.blocks.length);
  assert.equal(e.blocks.find((b) => b.block === 'oak_door' && !b.auto).props.facing, 'west');
});

test('an L-shaped house with a hip roof and a round tower with battlements compile', () => {
  const L = { ...cabin, purpose: 'a test L house', footprint: { shape: 'L', width: 11, depth: 9, cut_corner: 'back_right', cut_width: 5, cut_depth: 4 }, roof: { shape: 'hip', overhang: 0 }, symmetry: 'none' };
  const pl = compile(L, at, info);
  assert.deepEqual(pl.questions, []);
  assert.ok(pl.blocks.some((b) => b.part.includes('slope of the roof')));
  // a hip roof has no wall under it: the inside corner of the L is a valley, not a column of wall
  assert.equal(pl.blocks.filter((b) => b.part === 'the gable end under the roof').length, 0);
  const tower = { kind: 'building', purpose: 'a test tower', footprint: { shape: 'circle', diameter: 7 }, floors: 2, wall_height: 4,
    roof: { shape: 'flat', battlements: true }, materials: { walls: 'stone_bricks', floor: 'oak_planks', foundation: 'cobblestone', roof: 'stone_brick_slab', battlements: 'stone_brick_wall', door: 'spruce_door', window: 'glass' },
    symmetry: 'none', openings: [{ type: 'door', wall: 'front', at: 'center' }, { type: 'window', wall: 'left', at: 'center', width: 1, height: 2, sill: 1, floor: 1 }], decoration: [] };
  // two floors and no way up is a question, not a guess
  assert.ok(compile({ ...tower, roof_access: false }, at, info).questions.some((q) => /floor to floor/.test(q)));
  tower.inner_access = { type: 'ladder' }; tower.roof_access = true;
  const pt = compile(tower, at, info);
  // a ladder from the ground floor through the floor above and the roof, on the back wall, facing in
  const ladder = pt.blocks.filter((b) => b.block === 'ladder');
  assert.equal(ladder.length, 2 * (4 + 1));
  assert.ok(ladder.every((b) => b.props.facing === 'south' && b.x === ladder[0].x && b.z === ladder[0].z));
  assert.deepEqual(pt.questions, []);
  assert.ok(pt.blocks.filter((b) => b.part === 'the battlements').length > 4);
  assert.equal(pt.blocks.filter((b) => b.block === 'glass').length, 2);
});

test('what a design leaves open becomes a question, never a guess', () => {
  const q = checkDesign({ kind: 'building', purpose: 'x', footprint: { shape: 'rect', width: 5, depth: 5 }, floors: 1, wall_height: 3, roof: { shape: 'gable' }, materials: {}, openings: [], decoration: [] });
  assert.ok(q.some((s) => /walls/.test(s)));
  assert.ok(q.some((s) => /overhang/.test(s)));
  assert.ok(q.some((s) => /symmetric/.test(s)));
  assert.ok(compile({ ...cabin, materials: { ...cabin.materials, walls: 'oak_plank' } }, at, info).questions.some((s) => /not a block/.test(s)));
  const wide = compile({ ...cabin, openings: [{ type: 'door', wall: 'back', at: 'center' }, { type: 'window', wall: 'front', at: 0, width: 9, height: 1, sill: 1 }] }, at, info);
  assert.ok(wide.questions.some((s) => /does not fit/.test(s)));
});

test('paths, walls and fences follow the ground', () => {
  const path = compile({ kind: 'path', points: [[0, 0], [0, 9]], width: 2, material: 'gravel' }, at, info);
  assert.equal(path.columns.length, 20);
  assert.ok(path.columns.every((c) => c.mode === 'replace_top'));
  const fence = compile({ kind: 'fence', points: [[0, 0], [6, 0]], material: 'oak_fence', gate: 'oak_fence_gate', gates: [3] }, at, info);
  assert.equal(fence.columns.filter((c) => c.block === 'oak_fence_gate').length, 1);
  const wall = compile({ kind: 'wall', points: [[0, 0], [4, 0], [4, 4]], height: 2, material: 'cobblestone_wall' }, at, info);
  assert.equal(wall.columns.length, 9);
});

test('an answer in its own words is taken when it can mean one thing, and every question says where the answer goes', () => {
  const said = { kind: 'building', purpose: 'a test shelter', footprint: 'rect', width: 5, depth: 5, floors: 1, wall_height: 2, roof: { type: 'flat', battlements: false, roof_access: false },
    materials: { walls: 'cobblestone', floor: 'cobblestone', foundation: 'cobblestone', roof: 'cobblestone', door: 'oak_door' }, symmetry: 'none', openings: [{ kind: 'door', wall: 'front', position: 'center' }], decoration: [] };
  const copy = structuredClone(said);
  assert.deepEqual(compile(said, at, info).questions, []);
  assert.deepEqual(said, copy, 'the design it was given is left as it was');
  assert.deepEqual(tidyDesign({ ...said, roof: 'flat' }).roof, { shape: 'flat' });
  assert.ok(compile({ ...said, roof: 'something nice' }, at, info).questions.some((q) => /roof: \{shape:/.test(q)), 'it does not guess');
  assert.ok(compile({ ...said, openings: 'one doorway' }, at, info).questions.some((q) => /openings: a list/.test(q)), 'words where a list belongs are asked about, not an error');
  assert.ok(compile({ ...said, materials: { ...said.materials, door: 'dirt' } }, at, info).questions.some((q) => /not a door/.test(q)));
  for (const q of checkDesign({ kind: 'building', openings: [{}] })) assert.match(q, /\(.*[a-z_]+.*\)/, q);
});

test('any outline can be drawn, with a door at a named block of a wall that has corners in it', () => {
  const rows = ['  #####', '  #####', '#######', '#######', '#######', '###    ', '###    ']; const d = { ...cabin, footprint: { shape: 'drawn', rows }, symmetry: 'none', roof: { shape: 'flat', battlements: false }, roof_access: false, materials: { ...cabin.materials, roof: 'oak_planks' }, openings: [{ type: 'door', wall: 'front', at: [4, 0] }] };
  const p = compile(d, at, info); assert.deepEqual(p.questions, []); const fr = frame(at); const on = (x, y, z) => at3(p, ...Object.values(fr.world(x, y, z)));
  assert.equal(p.blocks.filter((b) => b.group === 'floor').length, rows.join('').replace(/ /g, '').length); assert.equal(on(0, 1, 0), undefined); assert.equal(on(4, 1, 0).block, 'oak_door'); assert.equal(on(0, 1, 4).block, 'oak_planks');
  assert.match(compile({ ...d, openings: [{ type: 'door', wall: 'front', at: [3, 3] }] }, at, info).questions[0], /does not fit in the front wall.*\[4,0\]/);
  assert.match(checkDesign({ ...d, footprint: { shape: 'drawn', rows: ['###  ', '###  ', '    #'] } })[0], /one piece/); assert.match(checkDesign({ ...d, footprint: { shape: 'drawn', rows: ['####', '####', '#   '] } })[0], /no room inside/);
});
test('details drawn by hand: a wall with a gap in it, an open part outside on posts, and what hangs in the air is asked about', () => {
  const details = [{ block: 'stone_bricks', from: [3, 1, 1], to: [3, 3, 3], what: 'the wall between' }, { block: 'air', from: [3, 1, 2], to: [3, 2, 2] }, { block: 'oak_log', from: [-3, 1, 0], to: [-3, 3, 0], axis: 'up' }, { block: 'oak_slab', from: [-3, 4, 0], to: [-1, 4, 0], half: 'bottom' }, { block: 'oak_stairs', from: [1, 1, 1], facing: 'back', half: 'bottom' }];
  const p = compile({ ...cabin, details }, at, info); assert.deepEqual(p.questions, []); const fr = frame(at); const w = (x, y, z) => Object.values(fr.world(x, y, z)); const on = (...c) => at3(p, ...w(...c));
  assert.equal(on(3, 1, 1).part, 'the wall between'); assert.equal(on(3, 1, 2), undefined); const [ax, ay, az] = w(3, 1, 2); assert.ok(p.air.some((s) => s.x === ax && s.y === ay && s.z === az)); assert.equal(on(-3, 2, 0).block, 'oak_log'); assert.equal(on(1, 1, 1).props.facing, fr.dir(0, 1));
  const [fx, , fz] = w(-3, 0, 0); assert.ok(p.foundation.some((f) => f.x === fx && f.z === fz && f.top === 64), 'ground under the post');
  assert.match(compile({ ...cabin, details: [{ block: 'stone', from: [-6, 9, 0] }] }, at, info).questions[0], /touch nothing/); assert.match(compile({ ...cabin, details, contents: [{ block: 'chest', at: [3, 1] }] }, at, info).questions[0], /stone_bricks of "the wall between" stands that is drawn there/);
  assert.match(checkDesign({ ...cabin, details: [{ block: 'stone', from: [0, 0, 0], to: [30, 40, 30] }] })[0], /4000 is the most/); assert.match(checkDesign({ ...cabin, floors: 2, inner_access: { type: 'own' } })[0], /not drawn yet/);
  assert.deepEqual(compile({ ...cabin, details: [] }, at, info).blocks, compile(cabin, at, info).blocks);
});
test('what stands in a cut-off corner of a drawn room is told where the nearest spots are, not that the room is a rectangle', () => {
  const rows = [' ##### ', '#######', '#######', '#######', '#######', '#######', ' ##### ']; const d = { ...cabin, footprint: { shape: 'drawn', rows }, symmetry: 'none', roof: { shape: 'flat', battlements: false }, roof_access: false, materials: { ...cabin.materials, roof: 'oak_planks' }, openings: [{ type: 'door', wall: 'front', at: 'center' }], contents: [{ block: 'chest', at: [1, 1] }] };
  const [q] = compile(d, at, info).questions; assert.match(q, /outline can stay.*\[2, 1\]/); assert.doesNotMatch(q, /across/);
});
test('a sloped roof on any outline is closed: nothing leads from the room out into the open', () => {
  const shapes = [['####   ', '####   ', '####   ', '#######', '#######', '#######', '#######'], ['###   ###', '###   ###', '###   ###', '#########', '#########', '#########'], ['   ####   ', '   ####   ', '   ####   ', '##########', '##########', '##########', '##########', '   ####   ', '   ####   ', '   ####   ']];
  for (const rows of shapes) for (const roof of [{ shape: 'gable', ridge: 'side_to_side' }, { shape: 'gable', ridge: 'front_to_back' }, { shape: 'hip' }, { shape: 'shed', ridge: 'side_to_side' }, { shape: 'shed', ridge: 'front_to_back' }]) for (const overhang of [0, 1]) {
    const p = compile({ ...cabin, footprint: { shape: 'drawn', rows }, symmetry: 'none', roof: { ...roof, overhang }, openings: [{ type: 'door', wall: 'front', at: [rows[0].indexOf('#') + 1, 0] }] }, at, info); assert.deepEqual(p.questions, []);
    const full = new Set(p.blocks.map((b) => `${b.x},${b.y},${b.z}`)); const f = p.blocks.find((b) => b.part === 'the floor'); const top = Math.max(...p.blocks.map((b) => b.y)) + 2; const seen = new Set(); const todo = [[f.x, f.y + 1, f.z]]; let out = false;
    while (todo.length && !out) { const [x, y, z] = todo.pop(); const k = `${x},${y},${z}`; if (seen.has(k) || full.has(k)) continue; seen.add(k); if (y >= top) out = true; for (const [a, b, c] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) if (y + b > f.y && Math.hypot(x + a - f.x, z + c - f.z) < 25) todo.push([x + a, y + b, z + c]); }
    assert.equal(out, false, `${roof.shape} ${roof.ridge ?? ''} ${overhang} over ${rows[0]}`);
  }
});
