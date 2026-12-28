import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventLog } from '../../mind/log.js';
import { actionWords, thought, thoughtInFull, thoughtsOf } from './thoughts.js';

const row = (half, a, over = {}) => ({ id: 7, real_time: '2026-01-01T10:00:00.000Z', role: 'planner', status: 'ok', total_ms: 900, half, error: null, response: JSON.stringify({ text: typeof a === 'string' ? a : JSON.stringify(a), reasoning: 'hm' }), ...over });

test('an action reads as words', () => {
  assert.equal(actionWords('quarry', { block: 'cobblestone', count: 40 }), 'quarry cobblestone, count 40');
  assert.equal(actionWords('go_to', '{"x":1,"y":2,"z":3,"distance":1}'), 'go to, at 1 2 3, distance 1'); assert.equal(actionWords('wait', 'no json'), 'wait, args no json');
});
test('a thought shows its why first, and also what the board has no word for', () => {
  const t = thought(row('planner', { options: ['a', 'b'], why: 'because', skill: 'eat', args_json: '{}', then: [{ skill: 'hunt', args_json: '{"animal":"cow"}' }], impossible: null, brand_new: 'x' }));
  assert.equal(t.title, 'eat'); assert.deepEqual(t.sections.map((s) => s.label), ['Why', 'What it could do', 'Next, if this works out', 'Brand new']); assert.deepEqual(t.sections[2].items, ['hunt cow']); assert.equal(t.reasoning, 'hm');
  assert.match(thought(row('strategy', { keep_road: true, plan_fits: false, plan_problem: 'gone' })).title, /plan does not hold/);
});
test('a failed, cut off or odd answer never breaks the board', () => {
  assert.ok(thought(row('plan', '', { status: 'error', error: 'timeout', response: null })).bad); assert.equal(thought(row('plan', '{"half":')).sections[0].text, '{"half":'); assert.equal(thought(row(null, '[1]')).title, 'Thinks'); assert.equal(thought(row('plan', '', { response: 'nonsense' })).sections.length, 0);
});
test('what it chooses now, the next moves that are left, and older thoughts', (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'thoughts-')); const life = { dataDir: dir }; t.after(() => rmSync(dir, { recursive: true, force: true }));
  assert.deepEqual(thoughtsOf(life), { now: null, list: [], more: false });
  const log = new EventLog(path.join(dir, 'life.db'), { lifeId: 't' }); const answer = { options: ['one', 'two'], why: 'first things first', skill: 'eat', args_json: '{}', then: [{ skill: 'dig', args_json: '{}' }, { skill: 'hunt', args_json: '{}' }, { skill: 'wait', args_json: '{}' }] };
  log.db.prepare("INSERT INTO model_calls (real_time, role, model, attempt, status, total_ms, request, response) VALUES ('2020-01-01T00:00:00.000Z', 'planner', 'm', 1, 'ok', 5, ?, ?)").run(JSON.stringify({ messages: [{ role: 'user', content: 'told' }], response_format: { json_schema: { name: 'planner' } } }), JSON.stringify({ text: JSON.stringify(answer) }));
  const a = log.append({ source: 'planner', kind: 'action_chosen', details: { skill: 'eat', args: {}, why: 'first things first' } }); const id = typeof a === 'object' ? a.id : a;
  log.append({ source: 'planner', kind: 'action_chosen', details: { skill: 'dig', args: {}, why: 'it was to follow', follows: id } });
  writeFileSync(path.join(dir, 'mind.json'), JSON.stringify({ action: { skill: 'dig', args: {} }, goals: [], plan: { parts: [{ what: 'p', done: null }] }, project: { state: 'open', part: 0 } }));
  const r = thoughtsOf(life); assert.equal(r.now.doing, 'dig'); assert.equal(r.now.why, 'first things first'); assert.deepEqual(r.now.options, ['one', 'two']); assert.deepEqual(r.now.next, ['hunt']); assert.ok(r.now.plan[0].now);
  assert.equal(r.list[0].title, 'eat'); assert.equal(thoughtsOf(life, { before: '2019' }).list.length, 0); assert.equal(thoughtsOf(life, { part: 'director' }).list.length, 0);
  assert.equal(thoughtInFull(life, 1).told[0].text, 'told'); assert.equal(thoughtInFull(life, 99), null); log.db.close();
});
