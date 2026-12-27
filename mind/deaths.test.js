import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Deaths } from './deaths.js';

test('two reports of one death become one place, with its cause and what was dropped', () => {
  let t = 1_000_000; const d = new Deaths(() => t);
  const where = { x: 10.4, y: 64, z: -3, dimension: 'overworld', mc_day: 3, mc_time: 100 };
  d.died({ message: 'It was slain' }, where); t += 3;
  d.died({ carried: { bread: 2 } }, where);
  assert.equal(d.list.length, 1);
  t += 120_000;
  const [line] = d.describe({ x: 110, y: 64, z: -3, dimension: 'overworld', mc_day: 3 });
  assert.match(line, /at 10 64 -3/); assert.match(line, /100 blocks from here/); assert.match(line, /2 minutes ago/); assert.match(line, /bread x2/);
});
test('it notices once that it came back, and forgets old places', () => {
  let t = 1_000_000; const d = new Deaths(() => t);
  const where = { x: 0, y: 64, z: 0, dimension: 'overworld', mc_day: 3 };
  d.died({ carried: { bread: 1 } }, where);
  assert.equal(d.perceived({ where, health: 20 }).length, 0, 'the moment of death is not a visit');
  t += 60_000;
  assert.equal(d.perceived({ where: { ...where, x: 100 }, health: 20 }).length, 0);
  assert.equal(d.perceived({ where: { ...where, x: 5 }, health: 20 }).length, 1);
  assert.equal(d.perceived({ where: { ...where, x: 5 }, health: 20 }).length, 0);
  assert.match(d.describe(where)[0], /been back/);
  assert.equal(d.describe({ ...where, mc_day: 20 }).length, 0);
});

test('standing where it died and seeing none of its things, it knows they are gone, also after a restart', () => {
  let now = 1000; const d = new Deaths(() => now); const w = { x: 10, y: 60, z: 10, dimension: 'overworld', mc_day: 1 };
  d.died({ carried: { coal: 3 } }, w); now += 60_000;
  const at = (x, entities = []) => ({ where: { ...w, x }, health: 20, entities });
  assert.equal(d.empty(at(20)).length, 0, 'too far away to tell'); assert.equal(d.empty(at(11, [{ name: 'item:coal' }])).length, 0, 'it still lies there');
  assert.equal(d.empty(at(11)).length, 1); assert.equal(d.empty(at(11)).length, 0); assert.match(d.describe(w)[0], /saw nothing of its things/);
  const again = new Deaths(() => now); again.restore([{ kind: 'death', real_time: new Date(1000).toISOString(), ...w, details: { carried: { coal: 3 } } }, { kind: 'death_place_empty', details: { x: 10, y: 60, z: 10 } }]);
  assert.match(again.describe(w)[0], /saw nothing of its things/);
});
