// Writes mind/things.json: everything in the game a character can have an impression of, straight from the game's data.
// Nobody picks from it by hand, or the project's own taste would sneak in. Run again when the Minecraft version changes:
//   node tools/things.js
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { loadConfig, ROOT } from '../config/load.js';
const version = loadConfig().server.minecraft_version;
const mc = createRequire(path.join(ROOT, 'body', 'package.json'))('minecraft-data')(version);
const names = (list) => [...new Set(list.map((t) => t.name))].sort();
const things = {
  minecraft_version: version,
  creature: names(mc.entitiesArray.filter((e) => ['animal', 'ambient', 'water_creature', 'hostile', 'passive', 'mob'].includes(e.type))),
  block: names(mc.blocksArray.filter((b) => !/(^|_)air$/.test(b.name))),
  item: names(mc.itemsArray.filter((i) => i.name !== 'air' && !mc.blocksByName[i.name])),
  landscape: names(mc.biomesArray),
  weather: ['clear', 'rain', 'thunder'], // the three states the game has
};
writeFileSync(path.join(ROOT, 'mind', 'things.json'), JSON.stringify(things, null, 1));
console.log(Object.entries(things).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.length : v}`).join(', '));
console.log('entity types in the data:', [...new Set(mc.entitiesArray.map((e) => e.type))].join(', '));
