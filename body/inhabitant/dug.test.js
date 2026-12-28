import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import Vec3 from 'vec3';
import { installDug } from './dug.js';
import { installDiggings } from './diggings.js';
import { watchEffort } from './effort.js';

test('a broken block is told as it was, also after a death, and holes and work by hand are noticed from it', async () => {
  // as Mineflayer does it: the event of its own carries the air that is left, and a death throws the listeners out
  const world = new Map(); const at = (p) => world.get(`${p.x},${p.y},${p.z}`) ?? { type: 0, name: 'air', position: p };
  const bot = new EventEmitter(); bot.entity = { position: new Vec3(0.5, 60, 0.5) }; bot.blockAt = (p) => at(p); bot.registry = { itemsByName: { stone_pickaxe: { id: 7 } } }; bot.heldItem = null;
  bot.dig = async (b) => { world.delete(`${b.position.x},${b.position.y},${b.position.z}`); bot.emit('diggingCompleted', at(b.position)); };
  installDug(bot); const told = []; const { tell } = installDiggings(bot, (k, d) => told.push(d)); const words = watchEffort(bot);
  bot.removeAllListeners('diggingCompleted');
  for (let i = 0; i < 15; i++) { const b = { type: 1, name: 'stone', material: 'mineable/pickaxe', position: new Vec3(i, 60, 0), digTime: (h) => (h === 7 ? 500 : 7500) }; world.set(`${i},60,0`, b); await bot.dig(b); }
  tell(); assert.equal(told[0].blocks, 15); assert.deepEqual(told[0].x, [0, 14]); assert.match(words(), /15 blocks of rock without a pickaxe/);
});
