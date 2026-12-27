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
