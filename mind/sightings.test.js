import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Sightings } from './sightings.js';
const at = (x, mc_day = 1, more = {}) => ({ where: { x: 0, z: 0, mc_day }, entities: [{ kind: 'animal', name: 'aa', hostile: false, x, y: 64, z: 0, ...more }] });
test('it remembers where it saw animals, notes each place once a day, and forgets nothing over a restart', () => {
  const s = new Sightings(); const log = [];
  const see = (p) => { const f = s.perceived(p); for (const d of f) log.push({ kind: 'creature_seen', mc_day: p.where.mc_day, details: d }); return f.length; };
  assert.deepEqual([see(at(10)), see(at(14)), see(at(200)), see(at(12, 2)), see(at(5, 2, { hostile: true })), see(at(5, 2, { kind: 'hostile' }))], [1, 0, 1, 1, 0, 0]);
  const look = { skill: 'search', ok: false, args: { what: 'bb' }, details: { walked: 90, told: 'it had walked that far: did not find bb on 90 blocks east, from 0 -5 to 90 -4' } };
  s.searched(look, 2);
  assert.match(s.describe({ x: 0, z: 0 }), /aa: at 12 64 0 on day 2, 12 blocks from here; at 200 64 0 on day 1/);
  assert.match(s.describe({}), /bb: none on the way from 0 -5 to 90 -4, on day 2/);
  const again = new Sightings(); again.restore([...log, { kind: 'action_result', mc_day: 2, details: look }]);
  assert.equal(again.describe({ x: 0, z: 0 }), s.describe({ x: 0, z: 0 }));
  const old = new Sightings(); old.restore([{ kind: 'choice_input', mc_day: 3, details: { perception: at(7) } }]); assert.match(old.describe({}), /aa: at 7 64 0 on day 3/);
  assert.equal(new Sightings().describe({}), null);
});
