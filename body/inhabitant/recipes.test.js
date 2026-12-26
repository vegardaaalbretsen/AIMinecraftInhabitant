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
