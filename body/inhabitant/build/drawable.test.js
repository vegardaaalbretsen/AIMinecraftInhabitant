import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { drawable } from './drawable.js';
const require = createRequire(new URL('../../package.json', import.meta.url));

test('nothing on this server is drawn as a question mark, and furniture is drawn', () => {
  const md = require('minecraft-data')('1.21.11'); const known = JSON.parse(readFileSync(require.resolve('prismarine-viewer/package.json').replace('package.json', 'public/blocksStates/1.21.4.json'), 'utf8'));
  const all = drawable(known, md.blocksArray); assert.deepEqual(md.blocksArray.filter((b) => !all[b.name]).map((b) => b.name), []);
  const parts = (n, k) => all[n].variants[k].model.elements; assert.equal(parts('chest', 'facing=north').length, 3); assert.equal(parts('red_bed', 'facing=east,part=head').length, 4);
  assert.deepEqual([parts('chest', 'facing=west')[2].from, parts('chest', 'facing=west')[2].to], [[0, 7, 7], [1, 11, 9]]); // the lock is on the side it faces
  for (const e of Object.values(all.red_bed.variants).flatMap((v) => v.model.elements)) assert.ok(e.from.every((v, i) => v < e.to[i]) && e.faces.up.texture);
  assert.equal(all.pale_oak_planks, known.birch_planks); assert.equal(all.cobblestone, known.cobblestone); assert.deepEqual(Object.keys(all.leaf_litter.variants[''].model.elements[0].faces), ['up']);
});
