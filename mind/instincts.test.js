import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventLog } from './log.js';
import { comfort, fear, bond, instincts, missing, toldPlace } from './instincts.js';
import { mood } from './feelings.js';

const make = () => { let where = { mc_day: 10, mc_time: 0, x: 0, y: 64, z: 0 }; const log = new EventLog(':memory:', { lifeId: 't', where: () => where }); return { log, at: (w) => { where = { ...where, ...w }; return where; }, add: (kind, details = {}) => log.append({ source: 't', kind, details }) }; };

test('its own lit room is at ease, a dark hole is not', () => {
  const home = { closed: true, floor: 30 }; const bed = { x: 1, y: 64, z: 1 }; const w = { x: 0, y: 64, z: 0 }; const night = { where: w, is_day: false, roof: true };
  const own = comfort({ ...night, lit: { spots: 9, dark: 0 }, closed_space: true }, home, bed)[0]; const hole = comfort({ ...night, walled_in: true, lit: { spots: 1, dark: 1 } }, null, null)[0]; const open = comfort({ ...night, roof: false }, null, null)[0];
  assert.equal(own, 0); assert.ok(hole > open && open > 0.5); assert.ok(comfort({ ...night, where: { ...w, x: 200 }, walled_in: true }, home, bed)[0] > 0.5, 'the room is far away'); assert.ok(comfort({ where: w, is_day: true }, null, null)[0] <= 0.1);
});

test('what killed it frightens it, less with the days and with fights it has won', () => {
  const { log, at, add } = make(); at({ x: 100 }); add('death', { message: 'Testa was slain by Zombie' }); const zombie = { entities: [{ name: 'zombie', hostile: true }] };
  const now = fear(log, { where: at({ x: 900 }), ...zombie }); assert.ok(now[0] >= 0.6); assert.match(now[1], /zombie/); assert.equal(fear(log, { where: at({}), entities: [{ name: 'spider', hostile: true }] })[0], 0);
  assert.match(fear(log, { where: at({ x: 105 }), entities: [] })[1], /died close to here/); const later = fear(log, { where: at({ x: 900, mc_day: 13 }), ...zombie }); assert.ok(later[0] < now[0] / 2);
  at({ mc_day: 10 }); add('action_result', { ok: true, skill: 'defend' }); assert.ok(fear(log, { where: at({}), ...zombie })[0] < now[0]); log.close();
});

test('it is bound to where it has slept and built, and feels it from afar', () => {
  const { log, at, add } = make(); assert.equal(bond(log, at({})), null); for (let i = 0; i < 20; i++) add('slept');
  assert.equal(bond(log, at({ x: 10 })).level, 0); const far = bond(log, at({ x: 900 })); assert.equal(far.level, 1); assert.equal(far.nights, 20);
  const p = { where: at({ x: 900 }), is_day: true }; assert.equal(instincts(p, { log, drives: { attachment: 0.4 } }).attachment.level, 0.4); log.close();
});

test('a night in a hole and work torn down lower the mood, a night at home lifts it', () => {
  const one = (kind, d) => { const { log, at, add } = make(); add(kind, d); const m = mood(log, at({})); log.close(); return m; };
  assert.ok(one('night_spent', { comfort: 0.9, why: 'it is shut into a hole' }).level < 0); assert.ok(one('night_spent', { comfort: 0, why: '' }).level > 0); assert.equal(one('night_spent', { comfort: 0.45, why: '' }).level, 0); assert.match(one('own_work_lost', { blocks: 60, what: 'its wall' }).why[0], /tore down its own work/);
});

test('it misses whom it is bound to: not while together, more with time and distance, and knows when they are not in the world', () => {
  const { log, at, add } = make(); const k = { name: 'Ola', called: 'Ola', strong: 1 }; const p = (over = {}) => ({ where: at({}), entities: [], online: ['Ola'], ...over });
  assert.match(missing(log, p(), k)[1], /has not seen Ola yet/); add('person_met', { name: 'Ola' }); assert.ok(missing(log, p(), k)[0] < 0.05); assert.deepEqual(missing(log, p({ entities: [{ name: 'Ola' }] }), k)[0], 0);
  at({ x: 400 }); const far = missing(log, p(), k); assert.ok(far[0] >= 0.5); assert.match(far[1], /400 blocks from here/); at({ mc_day: 11 }); assert.ok(missing(log, p(), k)[0] > far[0]); assert.match(missing(log, p({ online: [] }), k)[1], /not in this world just now/);
  assert.equal(instincts(p(), { log, bound: [k] })['missing Ola'].level, 1); assert.equal(instincts(p(), { log })['missing Ola'], undefined);
  assert.ok(mood(log, at({ mc_day: 10 }), { bound: [k] }).level > mood(log, at({}), {}).level); log.close();
});

test('where somebody is, it knows only from having seen them or from what they said', () => {
  const { log, at, add } = make(); const k = { name: 'Ola', called: 'Ola', strong: 1 }; const p = { where: at({}), entities: [], online: ['Ola'] };
  add('heard', { from: 'Ola', text: 'I have 3 fish' }); assert.equal(toldPlace(log, 'Ola'), null); assert.match(missing(log, p, k)[1], /only asking in the chat or finding them/);
  add('heard', { from: 'Ola', text: 'I am at -85 64 110' }); add('heard', { from: 'Ola', text: 'Good night' }); assert.match(missing(log, p, k)[1], /they said: "I am at -85 64 110"/); log.close();
});
