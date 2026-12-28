import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { describeInVain, inVain, whyNot } from './tries.js';

const log = (rows) => { const db = new DatabaseSync(':memory:'); db.exec('CREATE TABLE events (id INTEGER PRIMARY KEY, kind TEXT, mc_day INTEGER, x REAL, z REAL, details TEXT)'); const add = db.prepare("INSERT INTO events (kind, mc_day, x, z, details) VALUES ('action_result', ?, ?, ?, ?)"); for (const [day, d] of rows) add.run(day, 5, -176, JSON.stringify(d)); return { db }; };
test('what never works is counted, with why and where', () => {
  const dig = (y) => ({ ok: false, skill: 'dig_way', reason: 'not_finished', details: { ended: `water lies ahead at 5 ${y} -174, ${y - 50} deep, as high as the sea: near the shore` } });
  const l = log([[0, dig(61)], [1, dig(62)], [2, dig(61)], [2, dig(60)], [2, dig(63)], [2, dig(59)], [2, { ok: false, skill: 'dig_way', reason: 'body_gone' }], [2, { ok: true, skill: 'go_to' }], [2, { ok: false, skill: 'go_to', reason: 'not_found', message: 'no way' }]]);
  const v = inVain(l, { mc_day: 2 }); assert.equal(v.length, 1); assert.equal(v[0].tries, 5); assert.match(describeInVain(v), /dig_way: 5 times, and it worked NOT ONCE: water lies ahead \(5 times\)\. All within 1 blocks of x 5, z -176/);
  assert.equal(describeInVain([]), null);
});
test('a reflex that broke it off is a reason, somebody else turning it to other work is none', () => {
  assert.equal(whyNot({ reason: 'interrupted', details: { by: 'mode:self_preservation' } }), 'broken off by the self preservation reflex'); assert.equal(whyNot({ reason: 'interrupted' }), null);
  assert.equal(whyNot({ reason: 'needs_missing', missing: ['Frida in sight (nobody is in sight)'] }), 'lacking: Frida in sight');
});
