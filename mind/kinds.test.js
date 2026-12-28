import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventLog } from './log.js';
import { placesByKind, describeKinds } from './kinds.js';

const make = () => { const log = new EventLog(':memory:', { lifeId: 't', where: () => ({ mc_day: 1, x: 0, y: 64, z: 0, dimension: 'overworld' }) }); return { log, add: (kind, details, cause_id = null) => log.append({ source: 't', kind, details, cause_id }) }; };
const design = { kind: 'building', footprint: { width: 9, depth: 7 }, floors: 1, wall_height: 3 };

test('who has nothing is told of nothing: no sort of place is held up to be wanted', () => {
  const { log } = make(); assert.deepEqual(placesByKind(log), []); assert.equal(describeKinds([], { x: 0, z: 0 }), ''); log.close();
});
test('what it lives in is home, what it digs is the mine, what it sows is where food grows, by what it has done', () => {
  const { log, add } = make(); const c = add('action_chosen', { skill: 'build' }); for (let i = 0; i < 30; i++) add('block_placed', { x: i % 9, y: 64 + (i % 3), z: 0, block: 'stone', build_id: c });
  add('action_result', { skill: 'build', ok: false, args: { design, x: 0, y: 64, z: 0, facing: 'south' } }, c); const g = placesByKind(log)[0].ground;
  add('dug_out', { from: { x: 60, y: 64, z: 0 }, to: { x: 80, y: 40, z: 0 }, x: [60, 80], y: [40, 64], z: [0, 1], blocks: 90, under: 88 }); add('action_result', { skill: 'sow', ok: true, args: { seed: 'wheat_seeds', x: 30, y: 63, z: 9 } });
  add('place_named', { name: 'Deep', use: 'stone', kind: 'mine', x: 61, y: 63, z: 0 });
  const p = placesByKind(log); assert.deepEqual(p.map((o) => o.kind), ['home', 'mine', 'farm']); assert.equal(p[1].name, 'Deep');
  const w = describeKinds(p, { x: g.x[0] + 1, y: 64, z: g.z[0] + 1 }); assert.match(w, /HOME: .*In and out is by the door.*it IS the shelter/); assert.match(w, /it is in it now; not finished yet; no bed stands in it now/); assert.match(w, /MINE: [\s\S]*"Deep", at 80 40 0.*its way in at 60 64 0/); assert.match(w, /FARM: [\s\S]*wheat_seeds/); log.close();
});
