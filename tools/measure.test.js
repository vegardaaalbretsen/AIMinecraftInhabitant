import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validAnswer, request } from './measure.js';

test('a correct structured answer is valid, and wrong or broken ones are not', () => {
  const good = { health: 14, food: 9, is_night: true, threats: [{ kind: 'zombie', distance: 12 }, { kind: 'zombie', distance: 20 }],
    inventory: [{ item: 'bread', count: 3 }, { item: 'stone_axe', count: 1 }, { item: 'cobblestone', count: 17 }] };
  assert.equal(validAnswer(JSON.stringify(good)), true);
  assert.equal(validAnswer('```json\n' + JSON.stringify(good) + '\n```'), true);
  assert.equal(validAnswer(JSON.stringify({ ...good, health: 20 })), false);
  assert.equal(validAnswer(JSON.stringify({ ...good, threats: [] })), false);
  assert.equal(validAnswer('{"health": 14'), false);
});

test('the measuring prompt holds no goal or wish', () => {
  const text = JSON.stringify(request(100).messages).toLowerCase();
  for (const w of ['goal', 'want', 'wish', 'should', 'build', 'sheep', 'pickaxe', 'swamp', 'favourite', 'favorite']) assert.ok(!text.includes(w), w);
});
