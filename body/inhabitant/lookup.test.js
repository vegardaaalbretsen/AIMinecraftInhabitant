import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { facts } from './lookup.js';
import { whyNotHeld } from './build/holds.js';

const registry = createRequire(import.meta.url)('prismarine-registry')('1.21.11');
test('the tables of the game say what a thing is made of, what takes it and how it hangs', () => {
  const book = { ladder: [[{ stick: 7 }, { craftedCount: 3 }]] }; const f = (n) => facts(registry, (k) => book[k] ?? null, n);
  assert.match(f('ladder'), /7 stick make 3.*hangs on the side of a whole block/); assert.match(f('iron_ore'), /only when broken with .*stone_pickaxe.*gives raw_iron/); assert.match(f('bread'), /fills 5 of 20/); assert.equal(f('no_such_thing'), null); assert.match(f('wheat'), /walks through/); assert.match(f('stone'), /a whole block/);
});
test('a place that holds nothing says why', () => {
  const P = (x, y, z) => ({ x, y, z, offset: (a, b, c) => P(x + a, y + b, z + c) }); const bot = (m) => ({ blockAt: (p) => ({ name: m[`${p.x},${p.y},${p.z}`] ?? 'air' }) });
  assert.match(whyNotHeld(bot({ '0,0,-1': 'oak_slab' }), 'ladder', P(0, 0, 0)), /there is oak_slab/); assert.equal(whyNotHeld(bot({ '0,0,-1': 'stone' }), 'ladder', P(0, 0, 0)), null); assert.equal(whyNotHeld(bot({ '0,-1,0': 'stone' }), 'torch', P(0, 0, 0)), null);
  assert.match(whyNotHeld(bot({ '0,-1,0': 'stone', '0,1,0': 'cobblestone' }), 'oak_door', P(0, 0, 0)), /two blocks high.*cobblestone/); assert.equal(whyNotHeld(bot({ '0,-1,0': 'stone' }), 'oak_door', P(0, 0, 0)), null);
});
