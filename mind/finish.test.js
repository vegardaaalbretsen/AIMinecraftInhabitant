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
