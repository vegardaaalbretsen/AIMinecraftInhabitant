// Recipes from the world's datapack (server/datapack), taught to the body. Mineflayer and Mindcraft read recipes
// from minecraft-data, which only knows the game's own, so a name tag could never be crafted without this.
// The datapack's JSON is the one source: the server crafts by it, and this turns it into minecraft-data's form.
import minecraftData from 'minecraft-data';
import { datapackRecipes } from '../../server/datapack.js';

const bare = (id) => String(id).replace(/^minecraft:/, '');

/** One datapack recipe in minecraft-data's form, or null for a kind this does not handle. */
export function toMinecraftData(recipe, data) {
  const id = (name) => { const it = data.itemsByName[bare(name)]; if (!it) throw new Error(`unknown item ${name}`); return it.id; };
  const result = { id: id(recipe.result.id), count: recipe.result.count ?? 1 };
  if (recipe.type === 'minecraft:crafting_shaped') {
    const key = Object.fromEntries(Object.entries(recipe.key).map(([k, v]) => [k, id(Array.isArray(v) ? v[0] : v)]));
    return { result, inShape: recipe.pattern.map((row) => [...row].map((c) => (c === ' ' ? null : key[c]))) };
  }
  if (recipe.type === 'minecraft:crafting_shapeless') {
    return { result, ingredients: recipe.ingredients.map((v) => id(Array.isArray(v) ? v[0] : v)) };
  }
  return null;
}

const COLOURS = ['white', 'orange', 'magenta', 'light_blue', 'yellow', 'lime', 'pink', 'gray', 'light_gray', 'cyan', 'purple', 'blue', 'brown', 'green', 'red', 'black'];
const DYED = ['wool', 'carpet', 'bed'];

/**
 * minecraft-data keeps only the first choice where the game takes several: dyeing wool red reads "red_dye and
 * black_wool", though the game takes wool of any colour. This adds the other colours for wool, carpet and beds.
 * Returns how many recipes it added.
 */
export function addDyeingChoices(data) {
  let added = 0;
  for (const family of DYED) {
    for (const colour of COLOURS) {
      const out = data.itemsByName[`${colour}_${family}`];
      const dye = data.itemsByName[`${colour}_dye`];
      if (!out || !dye) continue;
      const list = (data.recipes[out.id] ??= []);
      for (const other of COLOURS) {
        if (other === colour) continue;
        const from = data.itemsByName[`${other}_${family}`];
        if (!from) continue;
        const ingredients = [dye.id, from.id];
        if (list.some((r) => r.ingredients && r.ingredients.length === 2 && r.ingredients.includes(dye.id) && r.ingredients.includes(from.id))) continue;
        list.push({ ingredients, result: { id: out.id, count: 1 } });
        added++;
      }
    }
  }
  return added;
}

/** Adds the datapack's recipes to minecraft-data for this version, once. Returns the item names it added. */
export function installDatapackRecipes(version) {
  const data = minecraftData(version);
  addDyeingChoices(data);
  const added = [];
  for (const r of datapackRecipes()) {
    const m = toMinecraftData(r, data);
    if (!m) continue;
    const list = (data.recipes[m.result.id] ??= []);
    if (!list.some((x) => JSON.stringify(x) === JSON.stringify(m))) list.push(m);
    added.push(bare(r.result.id));
  }
  return added;
}
