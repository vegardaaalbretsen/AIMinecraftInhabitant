import { test } from 'node:test';
import assert from 'node:assert/strict';
import Vec3 from 'vec3';
import { niche } from './inside.js';

// ground up to y = 0; it stands in a hole at 0,0,0 with dirt put round its head at y = 1
const pit = (put = {}) => ({ blockAt: (p) => {
  const k = `${p.x},${p.y},${p.z}`; const wall = ['1,1,0', '-1,1,0', '0,1,1', '0,1,-1', '0,2,0'].includes(k);
  const name = put[k] ?? (k === '0,0,0' || k === '0,1,0' ? 'air' : p.y <= 0 || wall ? 'dirt' : 'air');
  return { name, boundingBox: name === 'air' ? 'empty' : 'block' };
} });
test('closed in, a furnace goes into the wall at its feet, where solid ground is behind it', () => {
  const p = niche(pit(), new Vec3(0, 0, 0)); assert.equal(p.y, 0); assert.equal(Math.abs(p.x) + Math.abs(p.z), 1);
});
test('a wall with open air behind it is not taken out', () => {
  assert.deepEqual({ ...niche(pit({ '2,0,0': 'air' }), new Vec3(0, 0, 0)) }, { x: -1, y: 0, z: 0 });
  assert.equal(niche(pit({ '2,0,0': 'air', '-2,0,0': 'air', '0,0,2': 'air', '0,0,-2': 'air' }), new Vec3(0, 0, 0)), null);
});
