// Thinking ahead while the hands are busy: the next action is ready when the running one ends, and is thrown away when the moment has changed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventLog } from './log.js';
import { Mind } from './mind.js';
import { FakeBody } from './fake_body.js';

const fin = { kind: 'has_item', item: 'stuff', block: null, count: 99, x: null, y: null, z: null, radius: null };
const act = (skill, over = {}) => ({ options: [], why: `why ${skill}`, step: 's', skill, args_json: '{}', then: [], if_not: null, impossible: null, ...over });
const move = (skill) => ({ skill, args_json: '{}' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f) => { const t = Date.now(); while (!f()) { if (Date.now() - t > 3000) throw new Error('timed out'); await sleep(3); } };

function live(t, { planner, ahead, skills, is_day = true }) {
  const log = new EventLog(':memory:', { lifeId: 't' }); const calls = [];
  const queue = { state: 'available', stats: () => ({}), async call(role, req) {
    const half = req.response_format?.json_schema?.name; calls.push({ half, user: req.messages[1].content, system: req.messages[0].content });
    if (half === 'choice') return { text: JSON.stringify({ considered: [], keep_goal: false, goal: 'g', reason: 'r', gives_up: '', lasts: 'weeks', goal_id: null, old_goal: null, other_goals: [], wants: [], requests: [] }) };
    if (half === 'plan') return { text: JSON.stringify({ keep_plan: false, do_again: [], keep_design: false, design: null, plan: [{ what: 'w', finish: fin }], meanwhile: null }) };
    return { text: JSON.stringify(await (half === 'ahead' ? ahead : planner)(calls.filter((c) => c.half === half).length)) };
  } };
  const body = new FakeBody({ skills }); body.perception = { ...body.perception, is_day };
  const mind = new Mind({ log, queue, body: body.link, character: { name: 'Testa', sheet: 'x' }, skills: ['eat', 'dig', 'hunt', 'rest', 'wait'].map((name) => ({ name, args: {}, description: 't', timeout_s: 5 })),
    timing: { plannerGapMs: 1, directorGapMs: 0, retryMs: 5, alertGapMs: 60_000, strategyMs: 0 } }).start(); t.after(() => mind.stop(50));
  return { log, calls, mind, body, chosen: () => log.recent(99, 'action_chosen').map((e) => e.details) };
}
const slow = async () => { await sleep(40); return { ok: true }; }; const ok = () => ({ ok: true });

test('what comes next is thought out while the action runs, and begins without asking again', async (t) => {
  const { chosen, calls } = live(t, { planner: () => act('eat'), ahead: () => act('dig', { then: [move('hunt')] }), skills: { eat: slow, dig: slow, hunt: slow } });
  await until(() => chosen().length >= 4); const c = chosen();
  assert.deepEqual(c.slice(0, 4).map((x) => x.skill), ['eat', 'dig', 'hunt', 'dig']); assert.equal(c[1].thought_ahead, true); assert.equal(c[1].why, 'why dig'); assert.ok(c[2].follows);
  assert.equal(calls.filter((x) => x.half === 'planner').length, 1, 'only the first had to be waited for'); const a = calls.find((x) => x.half === 'ahead'); assert.match(a.system, /You think ahead/); assert.match(a.user, /Running now\neat/);
});
test('its own second way is taken at once when the first does not work out', async (t) => {
  const { chosen } = live(t, { planner: (n) => act(n === 1 ? 'eat' : 'rest', { then: [move('hunt')], if_not: n === 1 ? move('dig') : null }), ahead: () => act('rest'), skills: { eat: () => ({ ok: false, reason: 'needs_missing' }), dig: slow, rest: slow, hunt: slow } });
  await until(() => chosen().length >= 2); const c = chosen(); assert.equal(c[1].skill, 'dig'); assert.ok(c[1].instead_of); assert.match(c[1].why, /in case eat did not work out/);
});
test('nothing thought out beforehand is done after danger, after an unforeseen end, or after a wait in the dark', async (t) => {
  const never = () => act('hunt'); const planner = (n) => act(n === 1 ? 'eat' : 'rest', { if_not: n === 1 ? move('hunt') : null });
  const danger = live(t, { planner, ahead: never, skills: { eat: async (a, b) => { await sleep(20); b.event('danger', { creature: 'x', distance: 5 }); await sleep(10); return { ok: true }; }, rest: () => new Promise(() => {}), hunt: ok } });
  const cut = live(t, { planner, ahead: never, skills: { eat: () => ({ ok: false, reason: 'stopped' }), rest: () => new Promise(() => {}), hunt: ok } });
  const dark = live(t, { is_day: false, planner: (n) => act(n === 1 ? 'wait' : 'rest'), ahead: never, skills: { wait: slow, rest: () => new Promise(() => {}), hunt: ok } });
  for (const l of [danger, cut, dark]) { await until(() => l.chosen().length >= 2); assert.equal(l.chosen()[1].skill, 'rest'); }
  const thought = () => dark.calls.filter((c) => c.half === 'ahead'); await until(() => thought().length); await sleep(30); // it begins a moment after the action is chosen
  assert.equal(thought().length, 1, 'only for the action after the wait'); assert.match(thought()[0].user, /Running now\nrest/);
});
test('a bad answer while thinking ahead costs nothing: it is asked again when the action has ended', async (t) => {
  const { chosen } = live(t, { planner: (n) => act(n === 1 ? 'eat' : 'rest'), ahead: () => act(null, { impossible: 'no way' }), skills: { eat: slow, rest: slow } });
  await until(() => chosen().length >= 2); assert.equal(chosen()[1].skill, 'rest');
});
