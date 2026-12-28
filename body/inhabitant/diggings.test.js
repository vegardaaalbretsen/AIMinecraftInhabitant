import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import Vec3 from 'vec3';
import { installDiggings } from './diggings.js';

test('what it digs is told as one hole with its size, also when it stops in the middle, and little scrapes are not', () => {
  const bot = new EventEmitter(); bot.entity = { position: new Vec3(0.5, 64, 0.5) }; const told = []; const { tell } = installDiggings(bot, (k, d) => told.push([k, d]));
  const dig = (x, y, name = 'stone') => bot.emit('diggingCompleted', { name, position: new Vec3(x, y, 0) });
  for (let i = 0; i < 5; i++) dig(i, 60); tell(); assert.equal(told.length, 0);
  for (let i = 0; i < 20; i++) dig(i, 60 - i); dig(3, 60, 'oak_log'); bot.emit('end');
  assert.deepEqual([told[0][0], told[0][1].blocks, told[0][1].x, told[0][1].y], ['dug_out', 20, [0, 19], [41, 60]]);
});
