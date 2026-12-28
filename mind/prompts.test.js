import { test } from 'node:test';
import assert from 'node:assert/strict';

test('what it has no tool for is told with what that costs, and that it could make one now', async () => {
  const { toolWords } = await import('./prompts.js');
  const w = toolWords({ inventory: { stone_pickaxe: 1 }, can_make: { craft: [], at_table: ['stone_axe'], table: true } });
  assert.match(w, /No axe: wood .*four times.*It carries what one takes: stone_axe\./); assert.match(w, /No shovel: dirt/);
  assert.doesNotMatch(toolWords({ inventory: { stone_axe: 1, iron_shovel: 1 } }), /No axe|No shovel/);
});

test('how the land lies for digging down is told to who carries a pickaxe', async () => {
  const { formatPerception } = await import('./prompts.js'); const way = { free: 12, then: null }; const ways = { north: way, south: { free: 2, then: 'water' }, east: way, west: way };
  const p = { where: { x: 0, y: 64, z: 0 }, dig_from: [{ here: true, ways }, { x: 9, y: 66, z: 1, distance: 9, ways }], inventory: { stone_pickaxe: 1 } };
  assert.match(formatPerception(p, null), /from where it stands: north 12 or more, south 2, then water.*from 9 66 1, 9 blocks away/);
  assert.doesNotMatch(formatPerception({ ...p, inventory: {} }, null), /Digging down/);
});
