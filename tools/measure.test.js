import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validAnswer, request, makeTask } from './measure.js';

test('a correct structured answer is valid, and wrong or broken ones are not', () => {
  const good = { health: 14, food: 9, is_night: true, threats: [{ kind: 'zombie', distance: 12 }, { kind: 'zombie', distance: 20 }],
    inventory: [{ item: 'bread', count: 3 }, { item: 'stone_axe', count: 1 }, { item: 'cobblestone', count: 17 }] };
  const exp = { health: 14, food: 9, is_night: true, threats: 2, inventory: 3 };
  assert.equal(validAnswer(JSON.stringify(good), exp), true);
  assert.equal(validAnswer('```json\n' + JSON.stringify(good) + '\n```', exp), true);
  assert.equal(validAnswer(JSON.stringify({ ...good, health: 20 }), exp), false);
  assert.equal(validAnswer(JSON.stringify({ ...good, threats: [] }), exp), false);
  assert.equal(validAnswer('{"health": 14', exp), false);
});

test('every call gets a different state, so a cache can not answer it', () => {
  const texts = new Set(Array.from({ length: 50 }, () => makeTask().text));
  assert.ok(texts.size >= 49);
});

test('the measuring prompt holds no goal or wish', () => {
  const text = Array.from({ length: 30 }, () => JSON.stringify(request(100).messages)).join(' ').toLowerCase();
  for (const w of ['goal', 'want', 'wish', 'should', 'build', 'sheep', 'pickaxe', 'swamp', 'favourite', 'favorite']) assert.ok(!text.includes(w), w);
});
