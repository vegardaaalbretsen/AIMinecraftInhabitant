import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventLog } from './log.js';
import { buildings, describeBuildings, groundOf, tornDown } from './buildings.js';

const d = { kind: 'building', purpose: 'to sleep in', footprint: { shape: 'rect', width: 5, depth: 5 }, floors: 1, wall_height: 3 }; const args = { design: d, x: 0, y: 64, z: 0, facing: 'south' };
test('the ground is the same as the builder says', () => {
  const lies = (facing) => { const g = groundOf({ ...args, facing }); return [g.x, g.z]; };
  assert.deepEqual(lies('north'), [[-4, 0], [0, 4]]); assert.deepEqual(lies('south'), [[0, 4], [-4, 0]]); assert.deepEqual(lies('east'), [[-4, 0], [-4, 0]]); assert.deepEqual(lies('west'), [[0, 4], [0, 4]]); assert.equal(groundOf({ ...args, design: { kind: 'path' } }), null);
});
test('it is told what came of a building: finished, and never slept in', () => {
  let at = { mc_day: 3, x: 2, y: 65, z: -2 }; const log = new EventLog(':memory:', { lifeId: 't', where: () => at }); const add = (kind, details, cause_id = null) => { const e = log.append({ source: 'body', kind, details, cause_id }); return e?.id ?? e; };
  const work = (a, n, ok) => { const c = add('action_chosen', { skill: 'build', args: a }); for (let i = 0; i < n; i++) add('block_placed', { x: 1, y: 65, z: -1, block: 'stone', build_id: c }); add('action_result', { ok, skill: 'build', args: a, ms: 60_001 }, c); };
  add('slept', {}); assert.equal(describeBuildings(buildings(log)), null); work(args, 40, false); assert.match(describeBuildings(buildings(log)), /40 blocks placed\. It was never finished/);
  work({ ...args, x: 1 }, 20, true); add('action_result', { ok: true, skill: 'craft' }); at = { mc_day: 4, x: 30, y: 65, z: 30 }; add('slept', {});
  const w = describeBuildings(buildings(log)); assert.equal(buildings(log).length, 1, 'drawn again on the same ground'); assert.match(w, /5 by 5.*"to sleep in".*60 blocks placed\. Finished on day 3\. Since then it has slept in it 0 time\(s\) and has crafted in it\./s); assert.match(w, /30 blocks a minute/);
  const torn = tornDown(log, buildings(log), [[1, 65, -1], [9, 9, 9]]); assert.match(torn, /1 of those are blocks of what it built there itself: 5 by 5.*finished on day 3.*TEARS THAT DOWN/); assert.equal(tornDown(log, buildings(log), [[9, 9, 9]]), null);
  at = { mc_day: 5, x: 2, y: 65, z: -2 }; add('slept', {}); assert.match(describeBuildings(buildings(log)), /slept in it 1 time/);
});
