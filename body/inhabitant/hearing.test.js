import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spoken, speech, calls } from './hearing.js';

const formats = { 1: { name: 'minecraft:chat' }, 3: { name: 'minecraft:msg_command_incoming' }, 4: { name: 'minecraft:msg_command_outgoing' }, 5: { name: 'minecraft:say_command' } };
test('it tells speech to all from a private message, and hears nothing else', () => {
  const say = (type) => spoken({ type, senderName: '{"text":"Ann"}', plainMessage: ' hello  there ' }, formats);
  assert.deepEqual(say({ chatType: 1 }), { from: 'Ann', text: 'hello there', private: false });
  assert.deepEqual(say(3), { from: 'Ann', text: 'hello there', private: true });
  assert.equal(say(4), null); assert.equal(say(5), null); assert.equal(say(99), null);
});
test('a name can come as plain text or in pieces', () => {
  assert.equal(spoken({ type: 1, senderName: '"Ann"', plainMessage: 'x' }, formats).from, 'Ann');
  assert.equal(spoken({ type: 1, senderName: '{"text":"","extra":["An",{"text":"n"}]}', plainMessage: 'x' }, formats).from, 'Ann');
});
test('nothing it says can become a command', () => {
  assert.equal(speech('/op Ann'), 'op Ann'); assert.equal(speech('//stop\n/kill'), 'stop /kill');
  assert.equal(speech('hi', 'Ann'), '/tell Ann hi'); assert.equal(speech('hi', '@a'), null); assert.equal(speech('hi', 'Ann /op'), null);
  assert.equal(speech('  '), null); assert.ok(speech('x'.repeat(500), 'Ann').length <= 240);
});
test('from afar only a line with its name in it, or from another like itself, reaches it', () => {
  const h = { names: ['Halvor', 'HalvorDev'], kin: ['Toto'] };
  assert.ok(calls({ from: 'Ann', text: 'halvor, where are you?' }, h)); assert.ok(calls({ from: 'Toto', text: 'morning' }, h)); assert.ok(!calls({ from: 'Ann', text: 'morning' }, h));
});
