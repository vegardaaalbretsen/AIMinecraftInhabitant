import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { EventLog, KINDS } from './log.js';

const fixed = () => new Date('2026-12-26T12:00:00.000Z');
const where = () => ({ mc_day: 3, mc_time: 23000, dimension: 'overworld', x: 1.5, y: 64, z: -2 });
const open = (file = ':memory:') => new EventLog(file, { lifeId: 'test', where, now: fixed });

test('an event gets real time, game time, place, kind, details and cause', () => {
  const log = open();
  const a = log.append({ source: 'body', kind: 'slept' });
  const b = log.append({ source: 'body', kind: 'woke', details: { reason: 'dawn' }, cause_id: a });
  const e = log.get(b);
  assert.equal(e.life_id, 'test');
  assert.equal(e.real_time, '2026-12-26T12:00:00.000Z');
  assert.deepEqual([e.mc_day, e.mc_time, e.dimension, e.x, e.y, e.z], [3, 23000, 'overworld', 1.5, 64, -2]);
  assert.deepEqual(e.details, { reason: 'dawn' });
  assert.deepEqual(log.causes(b).map((x) => x.kind), ['woke', 'slept']);
});

test('events can not be changed or deleted', () => {
  const log = open();
  const id = log.append({ source: 'body', kind: 'death' });
  assert.throws(() => log.db.exec(`UPDATE events SET kind = 'woke' WHERE id = ${id}`), /append-only/);
  assert.throws(() => log.db.exec(`DELETE FROM events WHERE id = ${id}`), /append-only/);
  assert.throws(() => log.db.exec('DELETE FROM events'), /append-only/);
  assert.equal(log.get(id).kind, 'death');
});

test('a cause must be an event that already exists', () => {
  const log = open();
  assert.throws(() => log.append({ source: 'body', kind: 'woke', cause_id: 99 }), /earlier event/);
});

test('unknown kinds, bad game times and bad details are refused', () => {
  const log = open();
  assert.throws(() => log.append({ source: 'body', kind: 'made_up' }), /Unknown event kind/);
  assert.throws(() => log.append({ source: 'body', kind: 'woke', where: { mc_time: 24000 } }), /CHECK/);
  assert.throws(() => log.db.exec("INSERT INTO events (life_id, real_time, source, kind, details) VALUES ('t','x','s','woke','not json')"), /CHECK/);
});

test('an event without a known place is still recorded', () => {
  const log = new EventLog(':memory:', { lifeId: 'test', now: fixed });
  const e = log.get(log.append({ source: 'supervisor', kind: 'life_started' }));
  assert.equal(e.mc_day, null);
  assert.equal(e.x, null);
});

test('model calls keep their full input and output and are append-only', () => {
  const log = open();
  const id = log.appendModelCall({ role: 'planner', model: 'm', attempt: 1, status: 'ok', first_token_ms: 120, total_ms: 900,
    request: { messages: [{ role: 'user', content: 'hei' }] }, response: { text: 'hallo' } });
  const row = log.db.prepare('SELECT * FROM model_calls WHERE id = ?').get(id);
  assert.deepEqual(JSON.parse(row.request), { messages: [{ role: 'user', content: 'hei' }] });
  assert.deepEqual(JSON.parse(row.response), { text: 'hallo' });
  assert.throws(() => log.db.exec('DELETE FROM model_calls'), /append-only/);
});

test('the log survives closing and reopening, and kinds hold no goals', () => {
  const file = path.join(mkdtempSync(path.join(tmpdir(), 'log-')), 'life.db');
  const a = open(file);
  a.append({ source: 'supervisor', kind: 'life_started' });
  a.close();
  const b = open(file);
  assert.equal(b.recent(10).length, 1);
  b.close();
  // A kind may say that a goal was set, kept or closed, never what kind of goal it is.
  for (const k of KINDS) assert.doesNotMatch(k, /build|house|sheep|pickaxe|explore|farm|mine_|craft_/);
  assert.deepEqual([...KINDS].filter((k) => /goal/.test(k)).sort(), ['goal_dropped', 'goal_finished', 'goal_kept', 'goal_resumed', 'goal_set']);
});
