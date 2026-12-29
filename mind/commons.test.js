import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventLog } from './log.js';
import { shareLine, toldIn, commons, describeCommons, shareProblem } from './commons.js';
import { describeFood } from './food.js';
test('a place that is shared is heard with the right numbers, also when a person says it', () => {
  const l = shareLine({ what: 'Mine', name: 'Long Stair', x: 8.4, y: 98, z: -10, about: 'lit down to y 12, work goes on at 8 12 60' });
  assert.deepEqual(toldIn(l), { what: 'mine', name: 'Long Stair', x: 8, y: 98, z: -10, about: 'lit down to y 12, work goes on at 8 12 60' });
  assert.deepEqual(toldIn('hey all, our bridge is at 1 64 -3'), { what: 'bridge', name: 'our bridge', x: 1, y: 64, z: -3, about: '' }); assert.equal(toldIn('is our mine is at 1 2 3?'), null); assert.equal(toldIn('my bed is at 1 2 3'), null);
});
test('what is for all is known until something newer is told, and food is counted', () => {
  const log = new EventLog(':memory:', { lifeId: 't', where: () => ({ mc_day: 4, mc_time: 10, dimension: 'overworld', x: 0, y: 64, z: 0 }) }); const add = (kind, details) => log.append({ source: 'system', kind, details });
  add('place_told', { from: 'Ola', what: 'mine', name: 'Long Stair', x: 8, y: 98, z: -10, about: 'old' }); add('place_shared', { what: 'mine', name: 'long stair', x: 8, y: 98, z: -10, about: 'new' });
  assert.deepEqual(commons(log).map((c) => c.about), ['new']); assert.match(describeCommons(log, { x: 8, z: 0 })[0], /the mine "long stair", at 8 98 -10, 10 blocks from here, shared by itself on day 4: new/);
  assert.match(shareProblem(log, { what: 'mine', name: 'Long Stair', x: 8, y: 98, z: -10, about: 'new' }), /something new/); assert.match(shareProblem(log, { what: 'mine', name: 'x' }), /where it is/);
  add('action_result', { skill: 'hunt', ok: true, ms: 120000, gained: { beef: 3, leather: 1 } });
  assert.match(describeFood(log, { where: { mc_day: 4 }, inventory: { bread: 2, dirt: 9 } }, [{ contents: { cooked_beef: 1 } }]), /fill 10 of the 20.*8 more lie.*hunting: 3 beef in 1 time\(s\), 2 min.*never sown anything, nor had animals bear young, nor fished/); log.close();
});
