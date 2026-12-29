import { test } from 'node:test';
import assert from 'node:assert/strict';
import { idle, falseIn } from './truth.js';
const names = ['Toto', 'Frida', 'Vegard'];
test('good night said again leaves nothing to answer, a real line does', () => {
  for (const l of ['Toto, Goodnight. Light on.', 'Goodnight, Frida.', 'Vegard, Sleep well.', 'Frida, Goodnight, Frida. Rest well.', 'Toto, See you at dawn.']) assert.equal(idle(l, names), 'parting', l);
  for (const l of ['Vegard, Understood.', 'Toto, Good.', 'Toto, Noted.']) assert.equal(idle(l, names), 'nod', l);
  for (const l of ['Toto, The bread is late again. I am in my bed, closing my eyes.', 'Goodnight, Toto. Is the door shut?', 'Vegard, the chest came up short.', 'Frida, there is a creeper at your door']) assert.equal(idle(l, names), null, l);
});
test('what nothing shows may not be said, and the words have to be there', () => {
  const known = 'You are doing this: smelt {"item":"salmon"}. You are at 4 101 8.';
  assert.equal(falseIn([{ claim: 'it is smelting', kind: 'does', shown_by: 'You are doing this: smelt', holds: true }], known), null);
  assert.match(falseIn([{ claim: 'it is in bed', kind: 'does', shown_by: 'You are doing this: smelt', holds: false }], known), /in bed.*what is so: You are doing this: smelt/);
  assert.match(falseIn([{ claim: 'it goes to the shore at first light', kind: 'will', shown_by: null, holds: true }], known), /nobody has decided/);
  assert.match(falseIn([{ claim: 'it sleeps', kind: 'does', shown_by: 'You lie asleep under blankets', holds: true }], known), /nothing shows it/); assert.equal(falseIn([], known), null);
});
