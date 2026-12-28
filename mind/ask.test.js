import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventLog } from './log.js';
import { Mind } from './mind.js';
import { FakeBody } from './fake_body.js';
import { askProblem, describeAsks } from './ask.js';

test('it can ask only somebody who is there, and waits for an answer before it asks again', () => {
  const log = new EventLog(':memory:', { lifeId: 't', where: () => ({ mc_day: 2 }) }); const a = { player: 'Ola', what: '3 of something' };
  assert.equal(askProblem(log, a, ['Ola'], ['Me']), null); assert.match(askProblem(log, a, ['Kari']), /Ola in this world just now.*Kari/); assert.match(askProblem(log, { ...a, what: ' ' }, ['Ola']), /what/); assert.match(askProblem(log, { ...a, player: 'Me' }, null, ['Me']), /somebody else/);
  const said = log.append({ source: 't', kind: 'said', details: { to_whom: 'Ola', text: 'x' } }); log.append({ source: 't', kind: 'asked_for_help', details: { to: 'Ola', what: a.what, said_id: said } });
  assert.match(askProblem(log, a, ['Ola']), /an answer from Ola/); assert.equal(askProblem(log, a, ['Ola'], [], Date.now() + 200_000), null); assert.match(describeAsks(log)[0], /No answer yet/);
  log.append({ source: 't', kind: 'heard', details: { from: 'Ola', text: 'Come and get it' } }); assert.equal(askProblem(log, a, ['Ola']), null); assert.match(describeAsks(log)[0], /asked Ola for help: 3 of something.*"Come and get it"/); log.close();
});

test('the part that chooses actions chooses to ask, the talker says it, and the body is not troubled with it', async (t) => {
  const log = new EventLog(':memory:', { lifeId: 't', where: () => ({ mc_day: 0 }) }); const f = { kind: 'has_item', item: 'stuff', block: null, count: 9, x: null, y: null, z: null, radius: null }; let asked = 0; let told = null;
  const queue = { state: 'available', stats: () => ({}), async call(role, req) {
    const half = req.response_format?.json_schema?.name;
    if (role === 'talker') { told = req.messages[1].content; return { text: JSON.stringify({ about: 'talk', event_ids: [], request: null, offer: null, learned: null, intends: null, reply: 'Ola, could you spare nine of that stuff for me?' }) }; }
    if (half === 'choice') return { text: JSON.stringify({ considered: [], keep_goal: false, goal: 'g', reason: 'r', serves: '', gives_up: '', lasts: 'weeks', goal_id: null, old_goal: null, other_goals: [], wants: [], requests: [] }) };
    if (half === 'plan') return { text: JSON.stringify({ keep_plan: false, do_again: [], keep_design: false, design: null, plan: [{ what: 'p', finish: f }], meanwhile: null }) };
    return { text: JSON.stringify({ options: [], why: 'w', step: 's', skill: asked++ ? 'eat' : 'ask', args_json: asked > 1 ? '{}' : '{"player":"Ola","what":"nine of the stuff"}', then: [], if_not: null, impossible: null }) };
  } };
  const body = new FakeBody({ skills: { eat: () => new Promise(() => {}) } });
  const mind = new Mind({ log, queue, body: body.link, character: { name: 'Testa', sheet: 'x' }, kin: [{ name: 'OlaBody', called: 'Ola' }], skills: [{ name: 'eat', args: {}, description: 't', timeout_s: 5 }], timing: { plannerGapMs: 1, directorGapMs: 0, retryMs: 5, strategyMs: 0, prepareMs: 0 } }).start(); t.after(() => mind.stop(50));
  const at = Date.now(); while (!log.recent(9, 'action_result').length && Date.now() - at < 3000) await new Promise((r) => setTimeout(r, 5));
  const r = log.recent(9, 'action_result')[0].details; assert.equal(r.skill, 'ask'); assert.equal(r.ok, true, JSON.stringify(r)); assert.match(told, /You have decided to ask Ola for this: nine of the stuff/);
  assert.equal(log.recent(9, 'asked_for_help')[0].details.to, 'OlaBody'); assert.equal(log.recent(9, 'said')[0].details.to_whom, 'OlaBody');
});
test('a request that calls one by name does not go to another whose name begins alike', () => {
  const log = new EventLog(':memory:', { lifeId: 't' }); const on = ['OlaNor', 'Ola'];
  assert.match(askProblem(log, { player: 'OlaNor', what: 'Ola, bring the rope' }, on), /words are to Ola, and player is OlaNor/);
  assert.equal(askProblem(log, { player: 'Ola', what: 'Ola, bring the rope' }, on), null); assert.equal(askProblem(log, { player: 'OlaNor', what: 'Hello, bring the rope' }, on), null); log.close();
});
