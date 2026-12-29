import { test } from 'node:test';
import assert from 'node:assert/strict';
import Vec3 from 'vec3';
import { standsOn, besideIt, hiddenBy, dropBelow } from './digging.js';

const world = (put = {}) => (p) => { const name = put[`${p.x},${p.y},${p.z}`] ?? (p.y > 64 ? 'air' : 'dirt'); return { name, position: p, boundingBox: name === 'air' ? 'empty' : 'block' }; };

test('it steps off the block it is to break, onto firm ground', () => {
  const me = new Vec3(0.25, 65, 0.5); assert.ok(standsOn(me, { x: 0, y: 64, z: 0 })); assert.ok(standsOn(me, { x: -1, y: 64, z: 0 })); assert.ok(!standsOn(me, { x: 2, y: 64, z: 0 })); assert.ok(!standsOn(me, { x: 0, y: 63, z: 0 }));
  const s = besideIt(world({ '-1,64,0': 'air' }), { x: 0, y: 64, z: 0 }, me); assert.ok(s && !(s.x === 0 && s.z === 0) && !(s.x === -1 && s.z === 0)); assert.equal(besideIt(() => ({ name: 'air', boundingBox: 'empty' }), { x: 0, y: 64, z: 0 }, me), null);
  const pit = {}; for (let y = 63; y > 30; y--) pit[`0,${y},0`] = 'air'; assert.equal(dropBelow(world(pit), { x: 0, y: 64, z: 0 }), 24); assert.equal(dropBelow(world(), { x: 0, y: 64, z: 0 }), 0);
});

test('of a hidden block it hears what lies in front of it, and only what it can see', () => {
  const bot = { blockAt: world({ '0,65,0': 'oak_slab' }), inhabitant: { canSeeSpot: (p) => p.y === 65 } };
  assert.match(hiddenBy(bot, { x: 0, y: 64, z: 0 }), /against it lie oak_slab at 0 65 0\. Looking again/); bot.inhabitant.canSeeSpot = () => false; assert.doesNotMatch(hiddenBy(bot, { x: 0, y: 64, z: 0 }), /dirt|slab/);
});
