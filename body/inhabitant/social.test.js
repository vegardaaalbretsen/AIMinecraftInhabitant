import { test } from 'node:test';
import assert from 'node:assert/strict';
import Vec3 from 'vec3';
import { threwIt } from './social.js';

test('what it threw itself, standing close to somebody, is not counted as theirs', () => {
  const me = { position: new Vec3(0, 64, 0) }; const her = { position: new Vec3(1.2, 64, 0) }; const bot = { entity: me, players: { Me: { username: 'Me', entity: me }, Frida: { username: 'Frida', entity: her }, Far: { username: 'Far', entity: null } } };
  assert.equal(threwIt(bot, new Vec3(0.2, 65.3, 0)), null); assert.equal(threwIt(bot, new Vec3(1.1, 65.3, 0)), 'Frida'); assert.equal(threwIt(bot, new Vec3(9, 65.3, 0)), null);
});
