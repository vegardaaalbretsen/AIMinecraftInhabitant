import test from 'node:test';
import assert from 'node:assert/strict';
import { handmade, handWords } from './hand.js';

const slab = { x: 1, y: 3, z: 1, block: 'oak_slab', part: 'a ledge' };
test('what was changed by hand is not put back by the drawing', () => {
  const h = handmade(); assert.equal(h.over([slab]).kept.length, 1);
  h.note(slab, 'oak_slab', 'air'); assert.equal(h.over([slab]).kept.length, 0, 'taken out on purpose'); h.note(slab, 'air', 'oak_planks');
  const r = h.over([slab], { begin: true }); assert.deepEqual(r.kept, []); assert.match(handWords(r.by_hand), /oak_planks at 1 3 1, where the drawing has oak_slab/);
  assert.equal(h.over([{ ...slab, block: 'stone' }]).kept.length, 1, 'drawn anew there: the new drawing counts'); h.note(slab, 'oak_planks', 'oak_slab'); assert.equal(h.over([slab]).kept.length, 1, 'put back by hand');
});
test('clearing away what does not belong there is no change of the drawing', () => {
  const h = handmade(); h.note(slab, 'dirt', 'air'); assert.equal(h.over([slab]).kept.length, 1); assert.equal(handWords([]), null);
});
