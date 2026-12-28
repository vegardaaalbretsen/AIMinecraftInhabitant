import { test } from 'node:test';
import assert from 'node:assert/strict';
import { section, WAY_SKILLS } from './way.js';

test('a stretch is as wide and as high as was asked, across the way it goes, with room for the head on stairs', () => {
  assert.equal(section([0, -1], 0, 1, 2).length, 2); assert.equal(section([0, -1], -1, 1, 2).length, 3);
  const c = section([1, 0], 0, 5, 3); assert.equal(c.length, 15); assert.ok(c.every(([x]) => x === 0)); assert.deepEqual([...new Set(c.map((p) => p[2]))].sort((a, b) => a - b), [-2, -1, 0, 1, 2]);
  assert.equal(new Set(section([0, 1], 0, 4, 2).map((p) => p[0])).size, 4);
});
test('what is missing is said before anything is dug', () => {
  const bot = { health: 20, inventory: { items: () => [], emptySlotCount: () => 9 }, blockAt: () => ({ name: 'air', boundingBox: 'empty' }), entity: { position: { offset: () => ({ floored: () => ({ offset: () => ({}) }) }) } } };
  assert.deepEqual(WAY_SKILLS.dig_way.needs(bot, { direction: 'away', slope: 'steep', length: 3 }), ['direction to be north, south, east or west', 'slope to be down, level or up', 'a pickaxe']);
});
