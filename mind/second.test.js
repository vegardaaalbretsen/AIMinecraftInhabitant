import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventLog } from './log.js';
import { secondThought } from './second.js';
import { placesByKind, describeKinds } from './kinds.js';
import { isOwn } from './places.js';

const make = () => { const log = new EventLog(':memory:', { lifeId: 't', where: () => ({ mc_day: 1, x: 0, y: 64, z: 0, dimension: 'overworld' }) }); return { log, add: (kind, details, cause_id = null) => log.append({ source: 't', kind, details, cause_id }) }; };
const bed = { name: 'white_bed', x: 5, y: 64, z: 5 };

test('a bed that somebody else put there is thought about twice, its own is not, and sleeping in it does not make it its own', () => {
  const { log, add } = make(); add('others_place_seen', { block: 'white_bed', x: 5, y: 64, z: 5, with: ['Ola'] }); add('home_set', { x: 5, y: 64, z: 5 });
  assert.match(secondThought(log, 'dig', { x: 5, y: 64, z: 5 }, { furniture: [bed] }).words, /not put there by it.*Ola has been seen by it.*choose dig again/); assert.equal(isOwn(log, { ...bed, block: 'white_bed' }), false);
  add('action_result', { skill: 'place', ok: true, args: { block: 'white_bed', x: 5, y: 64, z: 5 } }); assert.equal(secondThought(log, 'dig', { x: 5, y: 64, z: 5 }, { furniture: [bed] }), null); log.close();
});
test('a new way down beside a mine is thought about twice; digging on in it is not, nor is the first', () => {
  const { log, add } = make(); const down = { direction: 'east', slope: 'down', length: 20 }; assert.equal(secondThought(log, 'dig_way', down, { where: { x: 0, y: 64, z: 0 } }), null);
  add('dug_out', { from: { x: 0, y: 64, z: 0 }, to: { x: 20, y: 44, z: 0 }, x: [0, 21], y: [44, 65], z: [0, 0], blocks: 60, under: 58 }); add('dug_out', { from: { x: 20, y: 44, z: 0 }, to: { x: 3, y: 62, z: 1 }, x: [0, 5], y: [60, 65], z: [0, 1], blocks: 14, under: 10 });
  const t = secondThought(log, 'dig_way', down, { where: { x: 10, y: 70, z: 10 } }); assert.match(t.words, /deepest end is at 20 44 0/); assert.equal(secondThought(log, 'dig_way', { ...down, x: 20, y: 44, z: 0 }, { where: { x: 10, y: 70, z: 10 } }), null);
  assert.equal(secondThought(log, 'dig_way', { ...down, slope: 'level' }, { where: { x: 10, y: 70, z: 10 } }), null); log.close();
});
test('a bed down a hole is a place for a night and no home; the house is, and it has no bed', () => {
  const { log, add } = make(); assert.deepEqual(placesByKind(log, { bed: { x: 0, y: 40, z: 0 } }).map((o) => o.kind), ['camp']);
  const c = add('action_chosen', { skill: 'build' }); for (let i = 0; i < 30; i++) add('block_placed', { x: 30 + (i % 9), y: 64 + (i % 3), z: 0, block: 'stone', build_id: c });
  add('action_result', { skill: 'build', ok: false, args: { design: { kind: 'building', footprint: { width: 9, depth: 7 }, floors: 1, wall_height: 3 }, x: 30, y: 64, z: 0, facing: 'south' } }, c);
  const p = placesByKind(log, { bed: { x: 0, y: 40, z: 0 } }); assert.deepEqual(p.map((o) => [o.kind, o.bed]), [['home', false], ['camp', true]]); assert.match(describeKinds(p, { x: 0, y: 40, z: 0 }), /no bed stands in it now[\s\S]*CAMP: /); log.close();
});
