import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Possessions, fewer } from './possessions.js';

const at = (x, y, z, more = {}) => ({ where: { x, y, z }, entities: [], ...more });

test('a chest: only what went missing between its last close and the next open counts', () => {
  const p = new Possessions();
  assert.equal(p.container({ x: 1, y: 2, z: 3, block: 'chest', when: 'opened', contents: { bread: 5 } }), null, 'first look: nothing to compare');
  assert.equal(p.container({ x: 1, y: 2, z: 3, block: 'chest', when: 'closed', contents: { bread: 2, diamond: 1 } }), null, 'it took 3 itself');
  const loss = p.container({ x: 1, y: 2, z: 3, block: 'chest', when: 'opened', contents: { bread: 2 } });
  assert.deepEqual(loss.missing, { diamond: 1 });
  assert.deepEqual(fewer({ a: 2 }, { a: 3 }), {});
});

test('a displayed thing that is gone, or a frame that is gone, is noticed when it looks there', () => {
  const p = new Possessions();
  const frame = (holds) => ({ name: 'item_frame', kind: 'object', x: 5, y: 64, z: 5, holds });
  assert.deepEqual(p.perceived(at(0, 64, 0, { entities: [frame('diamond_pickaxe')] })), []);
  assert.deepEqual(p.perceived(at(30, 64, 30)), [], 'far away it cannot tell');
  const [loss] = p.perceived(at(3, 64, 3, { entities: [frame(null)] }));
  assert.equal(loss.was, 'diamond_pickaxe');
  assert.equal(loss.now, 'empty frame');
  p.perceived(at(0, 64, 0, { entities: [frame('clock')] }));
  const [gone] = p.perceived(at(3, 64, 3));
  assert.equal(gone.now, 'no frame');
});

test('a named animal is missing only after a while of not being in sight from where it was', () => {
  let t = 0;
  const p = new Possessions(() => t);
  const sheep = { name: 'sheep', kind: 'mob', called: 'Bessie', x: 10, y: 64, z: 10 };
  p.perceived(at(8, 64, 8, { entities: [sheep] }));
  t = 30_000;
  assert.deepEqual(p.perceived(at(9, 64, 9)), [], 'not yet');
  t = 80_000;
  assert.deepEqual(p.perceived(at(9, 64, 9)), [], 'less than a minute since it first looked for it there');
  t = 200_000;
  const [loss] = p.perceived(at(9, 64, 9));
  assert.equal(loss.called, 'Bessie');
  assert.deepEqual(p.perceived(at(9, 64, 9)), [], 'reported once');
  p.perceived(at(9, 64, 9, { entities: [{ ...sheep, x: 20 }] }));
  assert.equal(p.animals.get('Bessie').reported, false, 'seen again: it can be missed again');
});

test('its own store is a chest it has put something into; a chest that is gone holds nothing any more', () => {
  const p = new Possessions(); const at = { block: 'chest', x: 1, y: 2, z: 3 }; const other = { block: 'chest', x: 9, y: 2, z: 3 };
  p.container({ ...other, when: 'opened', contents: { aa: 50 } }); p.container({ ...other, when: 'closed', contents: { aa: 40 } });
  assert.equal(p.stored('aa'), 0, 'taking from a chest does not make it its own');
  p.container({ ...at, when: 'opened', contents: { aa: 10 } }); p.container({ ...at, when: 'closed', contents: { aa: 300 } });
  assert.equal(p.stored('aa'), 300);
  p.container({ ...at, when: 'opened', contents: { aa: 300 } }); p.container({ ...at, when: 'closed', contents: { aa: 200 } });
  assert.equal(p.stored('aa'), 200, 'and it stays its own when it takes some out');
  assert.equal(p.chestGone(at).missing.aa, 200); assert.equal(p.stored('aa'), 0); assert.equal(p.chestGone(at), null);
});
