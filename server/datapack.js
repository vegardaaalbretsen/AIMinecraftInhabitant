// The world's datapack (server/datapack/inhabitant): recipes a survival player needs that 1.21.11 lacks.
// npm run server copies it into the world before Paper starts. The body learns the same recipes from the same
// files (body/inhabitant/recipes.js), because Mineflayer only knows the game's own.
import { cpSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const DATAPACK = path.join(path.dirname(fileURLToPath(import.meta.url)), 'datapack', 'inhabitant');

/** Copies the datapack into `<life.dir>/<level>/datapacks/inhabitant`. Only that folder is written. */
export function installDatapack(life, level = 'world') {
  const target = path.join(life.dir, level, 'datapacks', 'inhabitant');
  cpSync(DATAPACK, target, { recursive: true, force: true });
  return target;
}

/** The datapack's crafting recipes, as the game's JSON. */
export function datapackRecipes() {
  const dir = path.join(DATAPACK, 'data', 'inhabitant', 'recipe');
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(path.join(dir, f), 'utf8')));
}
