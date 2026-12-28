// Looking ahead: the road, the check of the plan, and that nobody waits for it. No Minecraft, no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventLog } from './log.js';
import { Mind } from './mind.js';
import { FakeBody } from './fake_body.js';
import { checkStrategy, strategyFrom, describeRoad, describeIfs } from './strategist.js';

const fin = (kind, over = {}) => ({ kind, item: null, block: null, count: null, x: null, y: null, z: null, radius: null, ...over });
const stage = (item, count) => ({ what: `${count} ${item} lie in the chest`, opens: 'more', days: 4, finish: fin('owns_item', { item, count }) });
const look = (over = {}) => ({ stands: 'It has 2 stuff.', undoes: 'It died 3 times.', keep_road: false, road: [stage('stuff', 1), stage('stuff', 500)], in_reach: 'A thing larger still.', plan_fits: true, plan_problem: null, if_so: [{ when: 'it gets dark', then: 'go on under ground' }], ...over });
const known = { owned: () => ({ carried: 2, stored: 0 }) };

test('a road needs several stages, each with a test of its own', () => {
  assert.equal(checkStrategy(look(), null), null); assert.match(checkStrategy(look({ road: [stage('stuff', 1)] }), null), /2 to 7/);
  assert.match(checkStrategy(look({ keep_road: true, road: [] }), null), /no road yet/); assert.match(checkStrategy(look({ plan_fits: false }), null), /does not say why/);
  assert.match(checkStrategy(look({ road: [stage('stuff', 1), { ...stage('stuff', 2), finish: fin('built') }] }), null), /single design/);
});
test('what is done of a road is read from the game, and stays done', () => {
  const st = strategyFrom(look(), null, {}, known); assert.deepEqual(st.road.map((s) => s.done), [true, false]);
  const later = strategyFrom(look({ keep_road: true, road: [] }), st, {}, { owned: () => ({ carried: 0, stored: 0 }) }); assert.deepEqual(later.road.map((s) => s.done), [true, false]);
  const w = describeRoad(st, {}, known); assert.match(w, /1\. .*\n.*\n +DONE\n2\. .*\n.*\n +THE STAGE IT IS AT/); assert.match(describeIfs(st), /When it gets dark: go on under ground/);
});

const until = async (f) => { const t = Date.now(); while (!f()) { if (Date.now() - t > 3000) throw new Error('timed out'); await new Promise((r) => setTimeout(r, 5)); } };
function live(t, strategy, ms = 60_000) {
  const log = new EventLog(':memory:', { lifeId: 't' }); const calls = []; let made = 0;
  const queue = { state: 'available', stats: () => ({}), async call(role, req, o) {
    const half = req.response_format?.json_schema?.name; calls.push({ role, half, user: req.messages[1]?.content });
    if (half === 'strategy') return { text: JSON.stringify(await strategy(calls)) };
    if (half === 'plan') return { text: JSON.stringify({ keep_plan: false, do_again: [], keep_design: false, design: null, plan: [{ what: `work ${++made}`, finish: fin('has_item', { item: 'stuff', count: 99 }) }], meanwhile: null }) };
    if (half === 'choice') return { text: JSON.stringify({ considered: [], keep_goal: false, goal: 'g', reason: 'r', gives_up: '', lasts: 'weeks', goal_id: null, old_goal: null, other_goals: [], wants: [], requests: [] }) };
    return { text: JSON.stringify({ step: 's', skill: 'look_around', args_json: '{}', why: 'because', then: [], impossible: null }) };
  } };
  let n = 0; const body = new FakeBody({ skills: { look_around: async (a, b) => { b.perception.inventory.stuff = ++n % 50; return { ok: true }; } } });
  const mind = new Mind({ log, queue, body: body.link, character: { name: 'Testa', sheet: 'x' }, skills: [{ name: 'look_around', args: {}, description: 't', timeout_s: 5 }], timing: { plannerGapMs: 1, directorGapMs: 0, retryMs: 5, strategyMs: ms } }).start();
  const beat = setInterval(() => mind.onHeartbeat({ where: { mc_day: 1, mc_time: 1000 } }), 10); t.after(() => { clearInterval(beat); return mind.stop(50); });
  return { log, calls, mind };
}
test('it acts on while it looks ahead, and whoever acts is then told the stage and what may happen', async (t) => {
  let release; const { log, calls, mind } = live(t, () => new Promise((r) => { release = () => r(look()); })); const acts = () => calls.filter((c) => c.role === 'planner').length;
  await until(() => mind.state.plan); await until(() => release); const before = acts(); await until(() => acts() > before + 3); release();
  await until(() => log.recent(99, 'strategy_set').length === 1); await until(() => /Where all this leads\nThe stage it is at: 500 stuff/.test(calls.at(-1).user ?? '') && /When it gets dark/.test(calls.at(-1).user)); await mind.stop();
  assert.equal(log.recent(99, 'plan_set').length, 1, 'a plan that fits is left alone');
});
test('a plan that does not hold is made anew without asking the Director', async (t) => {
  const { log, calls, mind } = live(t, () => look({ plan_fits: false, plan_problem: 'it counts on 24 stuff that are gone' }));
  await until(() => mind.state.plan); await until(() => log.recent(99, 'plan_set').length === 2); await mind.stop();
  assert.equal(calls.filter((c) => c.half === 'choice').length, 1); assert.match(calls.filter((c) => c.half === 'plan').at(-1).user, /24 stuff that are gone/);
  const set = log.recent(99, 'plan_set').at(-1); assert.equal(log.get(set.cause_id).kind, 'strategy_set'); assert.equal(log.get(log.get(set.cause_id).cause_id).kind, 'goal_set');
});
