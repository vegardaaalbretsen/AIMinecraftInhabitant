import { test } from 'node:test';
import assert from 'node:assert/strict';
import minecraftData from 'minecraft-data';
import { installDatapackRecipes } from './recipes.js';

test('the name tag recipe from the datapack reaches minecraft-data, which Mineflayer crafts by', () => {
  assert.deepEqual(installDatapackRecipes('1.21.11'), ['name_tag']);
  installDatapackRecipes('1.21.11'); // twice does not add it twice
  const d = minecraftData('1.21.11');
  const list = d.recipes[d.itemsByName.name_tag.id];
  assert.equal(list.length, 1);
  const [S, I, P] = ['string', 'iron_nugget', 'paper'].map((n) => d.itemsByName[n].id);
  assert.deepEqual(list[0].inShape, [[null, null, S], [null, I, null], [P, null, null]]);
});

test('wool, carpet and beds can be dyed from any colour, as in the game', () => {
  installDatapackRecipes('1.21.11');
  const d = minecraftData('1.21.11');
  const id = (n) => d.itemsByName[n].id;
  const red = d.recipes[id('red_wool')];
  assert.ok(red.some((r) => r.ingredients?.includes(id('white_wool')) && r.ingredients.includes(id('red_dye'))));
  assert.ok(d.recipes[id('blue_bed')].some((r) => r.ingredients?.includes(id('white_bed'))));
  assert.ok(!red.some((r) => r.ingredients?.includes(id('red_wool'))), 'not from its own colour');
});
