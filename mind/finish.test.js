import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkFinish, evaluateFinish } from './finish.js';

test('materials are ready when what is carried, stored and already standing covers the design', () => {
  const f = { kind: 'materials_ready' }; const survey = { loaded: true, needs: { aa: 100, bb: 1 } };
  const owned = (n) => (k) => (k === 'aa' ? n : { carried: 1, stored: 0 });
  assert.equal(checkFinish(f), null);
  assert.deepEqual(evaluateFinish(f, {}, { survey, owned: owned({ carried: 30, stored: 60 }) }), { done: false, evidence: 'still lacks 10 aa' });
  assert.equal(evaluateFinish(f, {}, { survey: { loaded: true, needs: { aa: 90, bb: 1 } }, owned: owned({ carried: 30, stored: 60 }) }).done, true, 'ten more stand by now');
  assert.equal(evaluateFinish(f, {}, { survey: null }).done, false);
});

test('health and food can be a finish test', () => {
  assert.equal(evaluateFinish({ kind: 'health_at_least', count: 12 }, { health: 11.5 }).done, false);
  assert.equal(evaluateFinish({ kind: 'food_at_least', count: 18 }, { food: 18 }).done, true);
});

test('a home is complete only when its room is whole, and what it lacks is named', () => {
  const f = { kind: 'closed_room' }; const see = (home) => evaluateFinish(f, {}, { home });
  assert.equal(see(null).done, false);
  assert.match(see({ closed: false, roof: false, open_sides: ['north'], outside: [{ block: 'furnace', x: 1, y: 2, z: 3 }] }).evidence, /lacks a roof over the bed and a wall to the north and a door; outside it stand furnace at 1 2 3/);
  assert.equal(see({ closed: true, roof: true, door: false }).done, false);
  assert.equal(see({ closed: true, roof: true, door: true }).done, true);
});

test('what is still carried is not stored', () => {
  const f = { kind: 'stored', item: 'aa', count: 5 }; assert.equal(checkFinish(f), null);
  assert.equal(evaluateFinish(f, {}, { owned: () => ({ carried: 9, stored: 0 }) }).done, false);
  assert.equal(evaluateFinish(f, {}, { owned: () => ({ carried: 0, stored: 5 }) }).done, true);
});
