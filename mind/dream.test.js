// The dream: when it is asked for, what holds as one, and how it reaches the other parts of the mind.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventLog } from './log.js';
import { Mind } from './mind.js';
import { FakeBody } from './fake_body.js';
import { checkDream, dreamDue, dreamFrom, cameTrue, describeDream } from './dream.js';
import { choiceMessages } from './prompts.js';

const fin = (over = {}) => ({ kind: 'owns_item', item: 'stuff', block: null, count: 99, x: null, y: null, z: null, radius: null, ...over });
const dream = (over = {}) => ({ considered: ['a', 'b'], keep_dream: false, what_changed: null, grows_from: 'its nature', dream: 'the great thing', other_life: 'otherwise', shows: [{ what: 'much stuff', finish: fin() }], ...over });
const p = { inventory: {} }; const old = dreamFrom(dream(), 3);

test('a dream is asked for after some days of life, and again only after something large', () => {
  let where = { mc_day: 5 }; const log = new EventLog(':memory:', { lifeId: 't', where: () => where }); const add = (kind, details = {}) => { log.append({ source: 't', kind, details }); };
  add('spawned'); assert.equal(dreamDue(log, null, 5), null); assert.match(dreamDue(log, null, 6).why, /first day of life/);
  where = { mc_day: 7 }; add('dream_set', old); assert.equal(dreamDue(log, old, 20), null, 'nothing large has happened');
  add('death', { message: 'it fell' }); assert.equal(dreamDue(log, old, 9), null, 'too soon'); assert.match(dreamDue(log, old, 11).why, /it died \(it fell\)/);
  where = { mc_day: 11 }; add('dream_kept'); assert.equal(dreamDue(log, old, 30), null); add('dream_reached'); assert.match(dreamDue(log, old, 11).why, /come true/);
  log.close();
});

test('a dream needs a test the game can answer, is not true already, and is not dropped without a reason', () => {
  assert.equal(checkDream(dream(), null, p), null); assert.match(checkDream(dream({ keep_dream: true }), null, p), /no dream yet/); assert.equal(checkDream(dream({ keep_dream: true }), old, p), null);
  assert.match(checkDream(dream(), old, p), /what_changed/); assert.match(checkDream(dream({ shows: [] }), null, p), /shows needs/); assert.match(checkDream(dream({ shows: [{ what: 'x', finish: fin({ kind: 'built' }) }] }), null, p), /single design/);
  assert.match(checkDream(dream(), null, { inventory: { stuff: 100 } }), /already today/); assert.equal(cameTrue(old, { inventory: { stuff: 100 } }), true); assert.match(describeDream(old, p), /the great thing[\s\S]*its nature[\s\S]*has 0 of 99/);
});

test('its dream is written down, wakes the part that chooses, and is told to it with what serves it', async (t) => {
  const log = new EventLog(':memory:', { lifeId: 't', where: () => ({ mc_day: 1 }) }); log.append({ source: 't', kind: 'spawned', details: {} }); const asked = [];
  const queue = { state: 'available', stats: () => ({}), async call(role, req) {
    const half = req.response_format?.json_schema?.name; asked.push({ role, half, user: req.messages[1].content });
    if (half === 'dream') return { text: JSON.stringify(dream()) };
    if (half === 'choice') return { text: JSON.stringify({ considered: [], keep_goal: false, goal: `g${asked.length}`, reason: 'r', serves: 'a step nearer', gives_up: '', lasts: 'weeks', goal_id: null, old_goal: 'later', other_goals: [], wants: [], requests: [] }) };
    if (half === 'plan') return { text: JSON.stringify({ keep_plan: false, do_again: [], keep_design: false, design: null, plan: [{ what: 'w', finish: fin() }], meanwhile: null }) };
    return { text: JSON.stringify({ options: [], why: 'w', step: 's', skill: 'eat', args_json: '{}', then: [], if_not: null, impossible: null }) };
  } };
  const body = new FakeBody({ skills: { eat: async () => { await new Promise((r) => setTimeout(r, 20)); return { ok: true }; } } });
  const mind = new Mind({ log, queue, body: body.link, character: { name: 'Testa', sheet: 'x' }, skills: [{ name: 'eat', args: {}, description: 't', timeout_s: 5 }], timing: { plannerGapMs: 1, directorGapMs: 0, retryMs: 5, strategyMs: 0, prepareMs: 0 } }).start(); t.after(() => mind.stop(50));
  const until = async (f) => { const at = Date.now(); while (!f()) { if (Date.now() - at > 3000) throw new Error('timed out'); mind.onHeartbeat({ where: { mc_day: 4, mc_time: 1000 } }); await new Promise((r) => setTimeout(r, 5)); } };
  await until(() => log.recent(9, 'dream_set').length); await until(() => asked.some((a) => a.half === 'choice' && /the great thing/.test(a.user)));
  await until(() => log.recent(9, 'goal_set').some((e) => e.details.serves === 'a step nearer')); assert.equal(asked.find((a) => a.half === 'dream').role, 'director'); assert.equal(log.recent(9, 'dream_set').length, 1);
});

test('without a dream nothing is claimed about one', () => {
  const s = { name: 'Testa', sheet: 'x', tastes: [], perception: {}, needs: {}, recent: [], goals: '', deaths: [], trigger: 't' };
  assert.doesNotMatch(choiceMessages(s)[1].content, /dream/); assert.match(choiceMessages({ ...s, dream: 'the great thing' })[1].content, /The dream of Testa's life, chosen by Testa\nthe great thing/);
});

test('the bed it lies down in is its bed at once, and a visitor is not taken for somebody who lives here', async (t) => {
  const log = new EventLog(':memory:', { lifeId: 't', where: () => ({ mc_day: 1 }) }); const body = new FakeBody({ skills: {} });
  const mind = new Mind({ log, queue: { state: 'available', stats: () => ({}), call: () => new Promise(() => {}) }, body: body.link, character: { name: 'Testa', sheet: 'x' }, kin: [{ name: 'Ola', called: 'Ola' }], skills: [] }); t.after(() => mind.stop(50));
  log.append({ source: 'body', kind: 'slept', details: {} }); mind.onBodyEvent('slept', { bed: { x: 1, y: 2, z: 3 } }, { mc_day: 1 }); mind.onBodyEvent('slept', { bed: { x: 1, y: 2, z: 4 } }, { mc_day: 2 });
  assert.deepEqual(mind.state.home, { x: 1, y: 2, z: 3 }); assert.equal(log.recent(9, 'home_set').length, 1, 'the other half is the same bed');
  assert.equal(mind.talker.called('Ola'), 'Ola'); assert.match(mind.talker.called('OlaNor'), /OlaNor \(a visitor, not the Ola who lives here\)/); assert.match(mind.talker.called('Testa99'), /not you/); assert.equal(mind.talker.called('Kari'), 'Kari');
});

test('a plan whose drawing never comes right is begun without it, and an answer that goes in circles is asked afresh', async (t) => {
  const log = new EventLog(':memory:', { lifeId: 't', where: () => ({ mc_day: 0 }) }); const seen = [];
  const f = { kind: 'has_item', item: 'stuff', block: null, count: 9, x: null, y: null, z: null, radius: null }; const part = (kind) => ({ what: `part ${kind}`, finish: kind === 'built' ? { ...f, kind, item: null, count: null } : f });
  const queue = { state: 'available', stats: () => ({}), async call(role, req) {
    const half = req.response_format?.json_schema?.name;
    if (half === 'choice') return { text: JSON.stringify({ considered: [], keep_goal: false, goal: 'g', reason: 'r', serves: '', gives_up: '', lasts: 'weeks', goal_id: null, old_goal: null, other_goals: [], wants: [], requests: [] }) };
    if (half === 'drawing') return { text: JSON.stringify({ ideas: [], seen: '', anew: false, change: { kind: 'building' }, more: [], done: true }) };
    if (half === 'plan') { seen.push(req.messages.length); return { text: JSON.stringify({ keep_plan: false, do_again: [], keep_design: false, design: { wish: 'w', from_old: false, x: 0, y: 64, z: 0, facing: 'south' }, plan: [part('has_item'), part('built')], meanwhile: null }) }; }
    return { text: JSON.stringify({ options: [], why: 'w', step: 's', skill: 'eat', args_json: '{}', then: [], if_not: null, impossible: null }) };
  } };
  const body = new FakeBody({ skills: { eat: () => new Promise(() => {}) } }); body.link.survey = async () => ({ questions: ['How high?'], format: 'THE FORMAT' });
  const mind = new Mind({ log, queue, body: body.link, character: { name: 'Testa', sheet: 'x' }, skills: [{ name: 'eat', args: {}, description: 't', timeout_s: 5 }], timing: { plannerGapMs: 1, directorGapMs: 0, retryMs: 5, strategyMs: 0, prepareMs: 0 } }).start(); t.after(() => mind.stop(50));
  const at = Date.now(); while (!log.recent(9, 'plan_set').length && Date.now() - at < 3000) await new Promise((r) => setTimeout(r, 5));
  const plan = log.recent(9, 'plan_set')[0].details; assert.deepEqual(plan.parts.map((x) => x.what), ['part has_item']); assert.equal(plan.design, null);
  assert.deepEqual(seen, [2, 4]);
});
