import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unknownNames } from './names.js';

test('a name the game does not have comes back with the names that come close', () => {
  const by = (...n) => Object.fromEntries(n.map((x) => [x, { name: x }]));
  const registry = { itemsByName: by('white_wool', 'black_wool', 'stick', 'oak_planks'), blocksByName: by('stone', 'white_wool') };
  assert.deepEqual(unknownNames(registry, { items: ['stick', 'wool', 'grey_wool', 'zzz'], blocks: ['stone'] }), [{ name: 'grey_wool', close: ['black_wool', 'white_wool'] }, { name: 'zzz', close: [] }]);
});
