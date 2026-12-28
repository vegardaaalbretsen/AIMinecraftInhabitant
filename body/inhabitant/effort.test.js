import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
import { watchEffort } from './effort.js';

const require = createRequire(new URL('../package.json', import.meta.url));
const registry = require('prismarine-registry')('1.21.11'); const Block = require('prismarine-block')(registry);
const block = (name) => Block.fromStateId(registry.blocksByName[name].defaultState, 1);

test('what was hit without its tool is told in seconds, and what was done with the tool, or was next to nothing, is not', () => {
  const bot = Object.assign(new EventEmitter(), { registry, heldItem: null }); const words = watchEffort(bot);
  for (let i = 0; i < 10; i++) bot.emit('diggingCompleted', block('oak_log'));
  bot.emit('diggingCompleted', block('dirt')); // under a second
  bot.heldItem = { name: 'stone_axe', type: registry.itemsByName.stone_axe.id };
  for (let i = 0; i < 10; i++) bot.emit('diggingCompleted', block('oak_log'));
  assert.equal(words(), 'It broke 10 blocks of wood without an axe: 30 seconds of hitting, which an axe of stone makes 8.');
  assert.equal(bot.listenerCount('diggingCompleted'), 0);
  const calm = watchEffort(bot); assert.equal(calm(), null);
});
