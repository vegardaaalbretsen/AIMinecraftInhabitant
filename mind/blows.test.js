import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventLog } from './log.js';
import { blows, describeBlows } from './blows.js';

test('it knows from its own life what a blow takes, how many are left and who has killed it', () => {
  const log = new EventLog(':memory:', { lifeId: 't' }); const add = (kind, details) => log.append({ source: 'body', kind, details, where: { mc_day: 5 } });
  assert.equal(describeBlows(blows(log), { health: 20, entities: [] }), null);
  for (const [amount, health] of [[4, 12], [4, 8], [3, 5], [2.1, 20]]) add('damaged', { amount, health, by: 'skeleton' });
  add('damaged', { amount: 6, health: 2, by: 'zombie' });
  add('death', { message: 'Testa was shot by Skeleton' }); add('death', { carried: {} }); add('action_result', { ok: false, skill: 'defend', ms: 5000, message: 'Stopped fighting at 2 health, too hurt to go on.' }); add('action_result', { ok: true, skill: 'defend', ms: 5000 });
  const w = describeBlows(blows(log), { health: 8.1, entities: [{ name: 'skeleton', hostile: true }, { name: 'zombie', hostile: true }, { name: 'witch', hostile: true }, { name: 'cow' }] });
  assert.match(w, /skeleton: a blow takes about 4, up to 4\. With the 8 health it has now, 3 would kill it\. One has killed it 1 time, last on day 5/);
  assert.match(w, /zombie: a blow takes about 6.*2 would kill it\.\n/); assert.match(w, /witch: none has ever hurt it/); assert.match(w, /3 hostile creatures/); assert.match(w, /died in or right after 2/);
  add('damaged', { amount: 2, health: 15, by: 'creeper' }); add('damaged', { amount: 18, health: 1, by: 'creeper' });
  assert.match(describeBlows(blows(log), { health: 17, entities: [{ name: 'creeper', hostile: true }] }), /a blast takes about 18, up to 18\..*ONE more would kill it/);
  assert.match(describeBlows(blows(log), { health: 3, entities: [] }), /ONE more would kill it/);
});
