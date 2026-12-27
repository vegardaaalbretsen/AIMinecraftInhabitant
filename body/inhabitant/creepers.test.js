import { test } from 'node:test';
import assert from 'node:assert/strict';
import { creeperCost } from './creepers.js';

test('a step costs more the closer it comes to a creeper, and nothing out of its reach', () => {
  const c = [{ x: 0.5, y: 64, z: 0.5 }];
  const at = (x) => creeperCost({ x, y: 64, z: 0 }, c);
  assert.equal(at(20), 0); assert.equal(at(8), 0);
  assert.ok(at(3) > at(6) && at(6) > 0);
  assert.equal(creeperCost({ x: 1, y: 64, z: 0 }, []), 0);
  assert.ok(at(0) < 100, 'dear, not forbidden: there may be no other way out');
});
