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

test('a plan that gathers everything before the site is touched is asked about, any other is not', async () => {
  const { gathersFirst } = await import('./plan.js'); const f = (...k) => k.map((kind) => ({ what: 'x', finish: { kind } })); const bare = { loaded: true, right: 0, total: 100, yard: { above: 7, holes: 2 } };
  assert.match(gathersFirst(f('owns_item', 'owns_item', 'materials_ready', 'built'), bare), /before part 4.*7 blocks stand/);
  assert.equal(gathersFirst(f('site_ready', 'owns_item', 'stands', 'built'), bare), null);
  assert.equal(gathersFirst(f('owns_item', 'owns_item', 'built'), { ...bare, right: 40 }), null, 'it is begun');
  assert.equal(gathersFirst(f('owns_item', 'has_item'), bare), null, 'nothing is to be built');
});

test('a house that lacks only its bed is told to lack nothing of the building itself', async () => {
  const { describeSurvey } = await import('./plan.js');
  const s = { loaded: true, total: 504, right: 9, parts: {}, needs: { oak_planks: 201, red_bed: 1 }, contents: [{ block: 'red_bed', stands: false }], inside: [] }; const has = (k) => ({ carried: k === 'red_bed' ? 0 : 201, stored: 0 });
  assert.match(describeSurvey(s, has), /Of the building itself nothing is missing.*\(1 red_bed\)/); assert.doesNotMatch(describeSurvey(s, () => ({ carried: 0, stored: 0 })), /nothing is missing/);
});
