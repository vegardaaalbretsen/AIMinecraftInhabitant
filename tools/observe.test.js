import test from 'node:test';
import assert from 'node:assert/strict';
import { EventLog } from '../mind/log.js';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { views, did, page, aimAt, lastReport, flag, landThere } from './observe.js';

test('holds a new report against the newest one on the same lives', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'observe-')); const put = (f, who, what) => writeFileSync(path.join(dir, f), JSON.stringify({ at: f, problems: [{ what }], facts: { people: { [who]: {} } } }));
  try { assert.equal(lastReport(dir, ['a']), null); put('2026-01-01T01.json', 'a', 'old'); put('2026-01-01T02.json', 'a', 'new'); put('2026-01-01T03.json', 'b', 'others'); writeFileSync(path.join(dir, '2026-01-01T04.json'), '{'); assert.equal(lastReport(dir, ['a', 'c']).problems[0].what, 'new'); } finally { rmSync(dir, { recursive: true }); }
  assert.equal(lastReport(path.join(dir, 'gone'), ['a']), null);
});

test('waits for the land before the picture, and says how much did not come', async () => {
  let come = 0; const bot = { world: { getColumn: (x) => come > 3 || x < 0 } }; assert.equal(await landThere(bot, { x: 0, z: 0 }, async () => { come++; }), 0); assert.ok(come > 3); assert.equal(await landThere({ world: { getColumn: () => null } }, { x: 0, z: 0 }, async () => {}, 2), 81);
});

test('takes its flags out of the names', () => {
  const a = ['x', '--every', '60', 'y']; assert.equal(flag(a, '--every', 0), 60); assert.deepEqual(a, ['x', 'y']); assert.equal(flag(a, '--every', 0), 0); assert.throws(() => flag(['--hours', 'z'], '--hours', 2));
});

test('homes close together are one view, others have their own', () => {
  assert.deepEqual(views([{ x: 0, y: 64, z: 0 }, { x: 10, y: 66, z: 0 }, { x: 100, y: 70, z: 0 }]), [{ x: 5, y: 65, z: 0 }, { x: 100, y: 70, z: 0 }]);
});

test('looks down at what lies below', () => {
  const a = aimAt({ x: 24, y: 88, z: 24 }, { x: 0, y: 64, z: 0 }); assert.ok(a.pitch < -0.6 && a.pitch > -0.7); assert.equal(a.yaw, Math.PI / 4);
});

test('counts what was done since a moment, and the page shows no markup from a log', () => {
  const log = new EventLog(':memory:', { lifeId: 't' }); const add = (kind, details) => log.append({ source: 'body', kind, details });
  add('goal_set', { goal: 'a <b>wall</b>' }); add('action_result', { skill: 'build', ok: true, ms: 60_000 }); add('action_result', { skill: 'build', ok: false, ms: 30_000, details: { placed: 45 }, message: 'Ran out of oak_stairs.' });
  const d = did(log.db, '2000-01-01'); assert.deepEqual(d.skills.build, { ok: 1, not: 1, minutes: 1.5, blocks_placed: 45, last_time_not: 'Ran out of oak_stairs.' }); assert.deepEqual(did(log.db, '2999-01-01').skills, {});
  assert.ok(!page({ at: '2026-01-01T00:00', sees: '', problems: [], good: '', progress: '', pictures: [], facts: { people: { t: d } } }).includes('<b>wall'));
});
