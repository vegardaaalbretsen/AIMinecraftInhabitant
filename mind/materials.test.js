import { test } from 'node:test';
import assert from 'node:assert/strict';
import { otherKinds, withKinds } from './materials.js';

const drawn = { design: { materials: { walls: 'stone', roof: 'dark_oak_stairs', ridge: 'dark_oak_slab' }, wall_height: 4, decoration: [{ block: 'dark_oak_slab' }] }, x: 1 };
const owned = (n) => ({ carried: { oak_stairs: 128, oak_slab: 24, cobblestone: 99 }[n] ?? 0, stored: 0 });
test('another kind of the same thing is noticed when only that is owned, and nothing else is', () => {
  const given = { design: { materials: { walls: 'cobblestone', roof: 'oak_stairs', ridge: 'oak_slab' }, wall_height: 9 }, x: 5 }; const k = otherKinds(drawn, given, owned);
  assert.deepEqual(k, { dark_oak_stairs: 'oak_stairs', dark_oak_slab: 'oak_slab' });
  assert.deepEqual(withKinds(drawn, k), { design: { materials: { walls: 'stone', roof: 'oak_stairs', ridge: 'oak_slab' }, wall_height: 4, decoration: [{ block: 'oak_slab' }] }, x: 1 });
});
test('the drawing holds while what it names is owned, or what is named instead is not', () => {
  const given = { design: { materials: { roof: 'oak_stairs' } } };
  assert.equal(otherKinds(drawn, given, () => ({ carried: 1, stored: 0 })), null); assert.equal(otherKinds(drawn, given, () => ({ carried: 0, stored: 0 })), null); assert.equal(otherKinds(drawn, {}, owned), null);
});
