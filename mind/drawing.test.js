import { test } from 'node:test';
import assert from 'node:assert/strict';
import { draw, drawingMessages, putDown, SHEETS } from './drawing.js';
import { craftOf, goodAt, teachers } from './craft.js';
import { EventLog } from './log.js';

const s = { name: 'N', sheet: 'sheet', goal: 'g', wish: 'round and bright', format: 'FORMAT', stores: 'none', place: 'here' };
const a = (o) => ({ ideas: [], seen: '', anew: false, change: {}, more: [], done: false, ...o });

test('only what an answer names is changed on the table, null takes away, and more is put on top', () => {
  assert.deepEqual(putDown({ a: 1, b: 2, details: [{ n: 1 }] }, a({ change: { b: null, c: 3 }, more: [{ n: 2 }] })), { a: 1, details: [{ n: 1 }, { n: 2 }], c: 3 });
  assert.deepEqual(putDown({ a: 1 }, a({ anew: true, change: { z: 1 } })), { z: 1 });
  assert.deepEqual(putDown(null, a({ change: { building: { roof: 1 }, details: [] } })), { kind: 'building', details: [], roof: 1 });
});
test('it is content only with what it has seen: a fault is told and the rest stays, an answer that cannot be read costs nothing', async () => {
  const told = []; const answers = [a({ ideas: ['x', 'y'], change: { kind: 'k', roof: 'bad' }, done: true }), null, a({ seen: 'roof wrong', change: { roof: 'good' }, done: true }), a({ seen: 'as wished', done: true })];
  const r = await draw({ s, ask: async (m) => { told.push(m[1].content); const n = answers.shift(); if (!n) throw new SyntaxError('half a word'); return n; }, look: async (d) => (d.roof === 'bad' ? { questions: ['Which roof?'] } : { questions: [], picture: `PICTURE of ${d.roof}` }) });
  assert.deepEqual(r, { design: { kind: 'k', roof: 'good' }, sheets: 4, ideas: ['x', 'y'], seen: 'as wished' });
  assert.match(told[1], /Which roof\?/); assert.match(told[2], /half a word/); assert.match(told[2], /"roof":"bad"/); assert.match(told[3], /PICTURE of good/); assert.match(told[3], /- roof wrong/);
});
test('what nobody can get into is never settled for, and out of paper it is the last sound drawing', async () => {
  let n = 0; const shut = await draw({ s, ask: async () => a({ change: { n: ++n }, done: true }), look: async () => ({ questions: [], picture: 'P', shut: true }) }); assert.equal(shut, null); assert.equal(n, SHEETS);
  n = 0; const r = await draw({ s, ask: async () => a({ change: { n: ++n } }), look: async (d) => (d.n > 5 ? { questions: ['?'] } : { questions: [], picture: 'P' }) }); assert.equal(r.design.n, 5);
});
test('an old drawing lies on the table with its picture, and may be kept as it is', async () => {
  const r = await draw({ s, old: { kind: 'old' }, ask: async (m) => { assert.match(m[1].content, /"kind":"old"[\s\S]*OLD PICTURE/); return a({ done: true }); }, look: async () => ({ questions: [], picture: 'OLD PICTURE' }) }); assert.deepEqual(r.design, { kind: 'old' }); assert.equal(r.sheets, 1);
  assert.match(drawingMessages(s, { design: null, picture: null, problem: null, notes: [], sheet: 1 })[1].content, /The paper is empty/);
});
test('what somebody explained is know-how from then on, beside what one knew before, and others know whom to ask', () => {
  const log = new EventLog(':memory:', { lifeId: 't' }); assert.equal(craftOf(log, {}), null);
  for (const how of ['Do it so.', 'Do it so.', 'And so.']) log.append({ source: 't', kind: 'taught', details: { from: 'F1', how } });
  const w = craftOf(log, { knows: '**Roofs.** Old.' }, () => 'Fay'); assert.match(w, /Old\.[\s\S]*- Fay, day \?: Do it so\.\n- Fay, day \?: And so\.$/);
  assert.deepEqual(goodAt({ knows: '**Roofs.** a\n\n**The ground.** b' }), ['roofs', 'the ground']); assert.equal(teachers([{ called: 'X' }]), null); assert.match(teachers([{ called: 'Fay', good_at: ['roofs'] }]), /Fay knows.*roofs.*asked/); log.close();
});

test('a patch put down beside a dwelling does not make the dwelling a patch', async () => {
  const { putDown, besides, mended } = await import('./drawing.js');
  const d = { kind: 'building', floors: 2, wall_height: 5, roof: { shape: 'gable' }, materials: { walls: 'oak_planks' } }; const a = { change: { footprint: { shape: 'rect', width: 11, depth: 13 }, garden: { kind: 'garden', soil: 'farmland' } }, more: [{ kind: 'fence', points: [] }, { block: 'torch', from: [0, 1, 0] }] };
  const n = putDown(d, a); assert.equal(n.kind, 'building'); assert.equal(n.soil, undefined); assert.equal(n.footprint.depth, 13); assert.equal(n.details.length, 1); assert.deepEqual(besides(d, a), ['garden', 'fence']);
  assert.equal(putDown(null, { change: { garden: { soil: 'farmland' } } }).kind, 'garden'); assert.equal(putDown(null, { change: { building: { floors: 1 } } }).kind, 'building');
  assert.deepEqual(mended({ ...d, kind: 'garden', soil: 'farmland', border: 'oak_log' }), d); assert.equal(mended({ kind: 'garden', soil: 'farmland' }).kind, 'garden');
});
