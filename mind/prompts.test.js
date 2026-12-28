import { test } from 'node:test';
import assert from 'node:assert/strict';

test('what it has no tool for is told with what that costs, and that it could make one now', async () => {
  const { toolWords } = await import('./prompts.js');
  const w = toolWords({ inventory: { stone_pickaxe: 1 }, can_make: { craft: [], at_table: ['stone_axe'], table: true } });
  assert.match(w, /No axe: wood .*four times.*It carries what one takes: stone_axe\./); assert.match(w, /No shovel: dirt/);
  assert.doesNotMatch(toolWords({ inventory: { stone_axe: 1, iron_shovel: 1 } }), /No axe|No shovel/);
});
