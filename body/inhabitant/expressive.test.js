import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toSignLines } from './expressive.js';
import { plainText } from './things.js';

test('sign text is split into whole words on four lines of fifteen characters', () => {
  assert.deepEqual(toSignLines('Here lies my first pickaxe'), ['Here lies my', 'first pickaxe']);
  assert.deepEqual(toSignLines('Top\nBottom'), ['Top', 'Bottom']);
  assert.equal(toSignLines('a b c d e f g h i j k l m n o p q r s t u v w x y z a b c d e f g h i j'), null, 'too long');
  assert.equal(toSignLines('Supercalifragilistic'), null, 'a word longer than a line');
  assert.equal(toSignLines('   '), null);
});

test('names and sign text come out plain whatever form the server sends', () => {
  assert.equal(plainText('{"text":"Bessie"}'), 'Bessie');
  assert.equal(plainText({ text: 'Old ', extra: [{ text: 'Faithful' }] }), 'Old Faithful');
  assert.equal(plainText({ type: 'string', value: 'Wooly' }), 'Wooly');
  assert.equal(plainText('plain'), 'plain');
});
