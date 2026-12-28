import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os'; import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { blocksOf, plansOf } from './plans.js';

const hut = { kind: 'building', purpose: 'a hut', footprint: { shape: 'rect', width: 6, depth: 5 }, floors: 1, wall_height: 3, roof: { shape: 'flat', battlements: false }, roof_access: false, inner_access: { type: 'none' }, materials: { walls: 'stone', floor: 'oak_planks', foundation: 'stone', roof: 'stone', window: 'glass', door: 'oak_door' }, symmetry: 'none', openings: [{ type: 'door', wall: 'front', at: 'center' }], decoration: [], contents: [] };
test('every drawing is shown once, with its wish, the one being built first', (t) => {
  assert.ok(blocksOf(hut).blocks.length > 60); assert.ok(blocksOf(hut).kinds.some((k) => k.name === 'oak_door'));
  const dir = mkdtempSync(path.join(os.tmpdir(), 'plans-')); t.after(() => rmSync(dir, { recursive: true, force: true })); assert.deepEqual(plansOf({ dataDir: dir }), { plans: [] });
  const db = new DatabaseSync(path.join(dir, 'life.db')); db.exec('CREATE TABLE events (id INTEGER PRIMARY KEY, kind TEXT, real_time TEXT, mc_day INT, details TEXT)');
  const add = db.prepare('INSERT INTO events (kind, real_time, mc_day, details) VALUES (?, ?, ?, ?)'); const big = { ...hut, purpose: 'a tall one', floors: 2, inner_access: { type: 'ladder' } }; const site = { x: 1, y: 64, z: 2, facing: 'east' };
  add.run('design_drawn', 'a', 1, JSON.stringify({ wish: 'small', ...site, design: hut })); add.run('plan_set', 'b', 1, JSON.stringify({ design: { ...site, design: hut } })); add.run('design_drawn', 'c', 2, JSON.stringify({ wish: 'tall', ...site, design: big })); add.run('plan_set', 'd', 2, JSON.stringify({ design: null })); db.close();
  writeFileSync(path.join(dir, 'mind.json'), JSON.stringify({ plan: { design: { ...site, design: hut } } }));
  const { plans } = plansOf({ dataDir: dir }); assert.deepEqual(plans.map((p) => [p.purpose, p.wish, p.now]), [['a hut', 'small', true], ['a tall one', 'tall', false]]); assert.deepEqual(plans[0].place, site); assert.equal(plans[0].design, undefined);
});
