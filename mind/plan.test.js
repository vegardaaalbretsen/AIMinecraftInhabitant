import { test } from 'node:test';
import assert from 'node:assert/strict';

test('what a design leaves outside is said, before and after it is built', async () => {
  const { describeSurvey: words } = await import('./plan.js'); const bed = { block: 'its bed', x: 1101, y: 96, z: 304 };
  const s = { loaded: true, rooms: true, covers: { x: [1093, 1099], y: [96, 100], z: [302, 306] }, total: 135, right: 135, built: true, inside: [], needs: {}, parts: {} };
  assert.match(words(s, null, [bed]), /It is built\. It covers x 1093 to 1099 and z 302 to 306.*OUTSIDE it stand: its bed at 1101 96 304 \(2 east of it\)/);
  const own = () => ({ carried: 0, stored: 0 });
  assert.match(words({ ...s, built: false, right: 0 }, own, [bed]), /OUTSIDE it stand: its bed/);
  assert.doesNotMatch(words(s, null, [{ ...bed, x: 1096 }]), /OUTSIDE/); assert.doesNotMatch(words({ ...s, rooms: false }, null, [bed]), /OUTSIDE/);
});
