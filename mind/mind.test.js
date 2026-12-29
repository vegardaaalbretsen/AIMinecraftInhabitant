// The thin mind against a fake body and a fake model: no Minecraft, no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventLog } from './log.js';
import { Mind, safeChore } from './mind.js';
import { FakeBody } from './fake_body.js';
import { ModelsUnavailableError } from './queue.js';
import { choiceMessages } from './prompts.js';
import { traceActions } from '../tools/trace-check.js';

const SKILLS = [
  { name: 'collect', args: { block: 'string', count: 'number?' }, description: 'test', timeout_s: 5 },
  { name: 'go_to', args: { x: 'number', y: 'number', z: 'number' }, description: 'test', timeout_s: 5 },
  { name: 'look_around', args: {}, description: 'test', timeout_s: 5 },
  { name: 'eat', args: {}, description: 'test', timeout_s: 5 },
  { name: 'sleep', args: {}, description: 'test', timeout_s: 5 },
];
const FAST = { plannerGapMs: 1, directorGapMs: 0, safeTickMs: 5, retryMs: 5, strategyMs: 0, prepareMs: 0 }; // the look ahead has tests of its own
const decides = (c) => c.role === 'director' || c.role === 'strategist'; // what it wants, and the plan for it
const character = { name: 'Testa', sheet: '- **Name:** Testa\n- **How bold is it?** Middling.' };

/** A fake model queue. director() and planner() return the parsed answer the model would give. */
function fakeQueue({ director, planner }) {
  const q = {
    state: 'available', calls: [],
    async call(role, req, o) {
      // the drawing table puts down what the plan's answer in the test holds, and is content when it has seen it
      if (req.response_format?.json_schema?.name === 'drawing') { q.drawings = (q.drawings ?? 0) + 1; return { text: JSON.stringify({ ideas: [], seen: '', anew: true, change: JSON.parse(q.sketch), more: [], done: true }) }; }
      q.calls.push({ role, req, o });
      if (q.state === 'unavailable') throw new ModelsUnavailableError();
      const wished = (a) => { if (!a?.design?.design_json) return a; const { design_json, ...d } = a.design; q.sketch = design_json; return { ...a, design: { wish: design_json, from_old: false, ...d } }; };
      // a test's director() gives both halves of a decision at once: what it wants, and the plan for it
      const half = req.response_format?.json_schema?.name;
      if (half === 'plan' && q.whole) { const a = q.whole; q.whole = null; return { text: JSON.stringify(wished(a)) }; }
      const a = decides({ role }) ? director(q) : planner(q);
      if (half === 'choice') q.whole = a;
      return { text: JSON.stringify(half === 'plan' ? wished(a) : a) };
    },
    stats: () => ({ state: q.state }),
  };
  return q;
}
const fin = (kind, over = {}) => ({ kind, item: null, block: null, count: null, x: null, y: null, z: null, radius: null, ...over });
const goalAnswer = ({ project = 'p1', finish = fin('has_item', { item: 'stuff', count: 3 }), ...over } = {}) => ({ keep_goal: false, goal: 'g1', reason: 'r1',
  keep_plan: false, do_again: [], keep_design: false, design: null, plan: [{ what: project, finish }], ...over });
const keepAnswer = (do_again = []) => goalAnswer({ keep_goal: true, keep_plan: true, plan: [], do_again });
const act = (skill, args = {}, step = 'step one') => ({ step, skill, args_json: JSON.stringify(args), why: 'because', impossible: null });

async function until(cond, ms = 3000) {
  const t0 = Date.now();
  while (!cond()) { if (Date.now() - t0 > ms) throw new Error('timed out waiting'); await new Promise((r) => setTimeout(r, 5)); }
}
const kinds = (log) => log.recent(1000).map((e) => e.kind);

test('the goal and its reason are logged before any action, and every action traces back to the goal', async () => {
  const log = new EventLog(':memory:', { lifeId: 't' });
  const body = new FakeBody({ skills: { collect: (a, b) => { b.perception.inventory.stuff = (b.perception.inventory.stuff ?? 0) + 1; return { ok: true }; } } });
  const queue = fakeQueue({ director: () => goalAnswer(), planner: () => act('collect', { block: 'stuff' }) });
  const mind = new Mind({ log, queue, body: body.link, character, skills: SKILLS, timing: FAST }).start();
  await until(() => kinds(log).includes('project_finished') && queue.calls.filter((c) => decides(c)).length >= 2);
  await mind.stop();
  const k = kinds(log);
  assert.ok(k.indexOf('goal_set') < k.indexOf('action_chosen'), 'goal before action');
  assert.equal(log.recent(1, 'goal_set')[0].details.reason, 'r1');
  const t = traceActions(log);
  assert.ok(t.actions >= 3);
  assert.equal(t.untraced.length, 0);
  // finished by the game state: three collected
  assert.match(log.recent(1, 'project_finished')[0].details.evidence, /carries 3 of 3 stuff/);
  // the Director was told about the finished project
  assert.ok(queue.calls.filter((c) => decides(c)).length >= 2);
});

test('a failed action is blocked in the same place until something changes', async () => {
  const log = new EventLog(':memory:', { lifeId: 't' });
  let tries = 0;
  const body = new FakeBody({ skills: {
    collect: () => { tries++; return { ok: false, reason: 'not_found', message: 'Could not find any' }; },
    look_around: (a, b) => { b.perception.blocks.stuff_ore = { count: 1, nearest: { x: 1, y: 60, z: 1, distance: 3 } }; return { ok: true }; },
  } });
  let n = 0;
  const queue = fakeQueue({ director: () => goalAnswer(), planner: () => (++n === 3 ? act('look_around') : act('collect', { block: 'stuff' })) });
  const mind = new Mind({ log, queue, body: body.link, character, skills: SKILLS, timing: FAST }).start();
  await until(() => n >= 5);
  await mind.stop();
  const k = kinds(log);
  assert.ok(k.includes('action_blocked'), 'the second try in the same state is blocked');
  // tries: 1 before the block; look_around changes what it sees, so collect may run again once
  assert.equal(tries, 2);
  const blocked = log.recent(1, 'action_blocked')[0];
  assert.equal(blocked.details.failed_because, 'not_found');
});

test('when the models stop answering it stops, goes home and keeps safe; when they return the Director wakes', async () => {
  const log = new EventLog(':memory:', { lifeId: 't' });
  log.append({ source: 'mind', kind: 'home_set', details: { x: 50, y: 64, z: 50 } });
  const body = new FakeBody({ skills: { go_to: (a, b) => { Object.assign(b.perception.where, { x: a.x, y: a.y, z: a.z }); return { ok: true }; }, look_around: () => ({ ok: true }) } });
  const queue = fakeQueue({ director: () => goalAnswer(), planner: () => act('look_around') });
  queue.state = 'unavailable';
  const mind = new Mind({ log, queue, body: body.link, character, skills: SKILLS, timing: FAST }).start();
  await until(() => kinds(log).includes('safe_mode_entered') && body.perception.where.x === 50);
  assert.ok(body.requests.some((r) => r.name === 'stop'), 'it stopped what it was doing');
  queue.state = 'available';
  await until(() => kinds(log).includes('goal_set'));
  await mind.stop();
  const k = kinds(log);
  assert.ok(k.indexOf('safe_mode_left') < k.indexOf('goal_set'));
  const t = traceActions(log);
  assert.equal(t.untraced.length, 0);
  assert.ok(t.safeMode >= 1, 'safe-mode actions trace back to safe_mode_entered');
});

test('after a restart the mind continues the same project without asking the Director', async () => {
  const log = new EventLog(':memory:', { lifeId: 't' });
  const body = new FakeBody({ skills: { look_around: () => ({ ok: true }) } });
  const q1 = fakeQueue({ director: () => goalAnswer(), planner: () => act('look_around') });
  const m1 = new Mind({ log, queue: q1, body: body.link, character, skills: SKILLS, timing: FAST }).start();
  await until(() => kinds(log).includes('action_result'));
  await m1.stop();
  const q2 = fakeQueue({ director: () => goalAnswer({ goal: 'other' }), planner: () => act('look_around') });
  const m2 = new Mind({ log, queue: q2, body: body.link, character, skills: SKILLS, timing: { ...FAST, directorGapMs: 60_000 } }).start();
  await until(() => q2.calls.length >= 2);
  await m2.stop();
  assert.ok(kinds(log).includes('mind_restored'));
  assert.equal(q2.calls[0].role, 'planner');
  assert.equal(log.recent(1, 'goal_set')[0].details.goal, 'g1');
});

test('a dying body ends the action as body_gone, and the mind waits for the next body', async () => {
  const log = new EventLog(':memory:', { lifeId: 't' });
  const body = new FakeBody({ skills: { look_around: (a, b) => new Promise(() => { setTimeout(() => b.crash(), 10); }) } });
  const queue = fakeQueue({ director: () => goalAnswer(), planner: () => act('look_around') });
  const mind = new Mind({ log, queue, body: body.link, character, skills: SKILLS, timing: FAST }).start();
  await until(() => kinds(log).includes('action_result'));
  assert.equal(log.recent(1, 'action_result')[0].details.reason, 'body_gone');
  await until(() => mind.state.mode === 'waiting_for_body');
  await mind.stop();
});

test('an unusable Director answer is logged and asked again, never acted on', async () => {
  const log = new EventLog(':memory:', { lifeId: 't' });
  const body = new FakeBody({ skills: { look_around: () => ({ ok: true }) } });
  let n = 0;
  const queue = fakeQueue({ director: () => (++n === 1 ? goalAnswer({ finish: { kind: 'feelings', item: null, block: null, count: null, x: null, y: null, z: null, radius: null } }) : goalAnswer()), planner: () => act('look_around') });
  const mind = new Mind({ log, queue, body: body.link, character, skills: SKILLS, timing: FAST }).start();
  await until(() => kinds(log).includes('action_result'));
  await mind.stop();
  assert.match(log.recent(1, 'model_answer_invalid')[0].details.problem, /unknown finish kind/);
  assert.equal(log.recent(10, 'goal_set').length, 1);
});

test('safe chores: eat when hungry, go home, sleep at night at home, look around now and then', () => {
  const p = { where: { x: 0, y: 64, z: 0 }, food: 20, inventory: {}, is_day: true };
  const home = { x: 30, y: 64, z: 0 };
  assert.equal(safeChore({ ...p, food: 10, inventory: { bread: 2 } }, home).skill, 'eat');
  assert.equal(safeChore(p, home).skill, 'go_to');
  assert.equal(safeChore({ ...p, is_day: false }, home, { wentHome: true }).skill, 'sleep');
  assert.equal(safeChore(p, null, { lastLook: 0 }).skill, 'look_around');
  assert.equal(safeChore(p, null, { lastLook: Date.now() }), null);
});

test('a craft that lacks ingredients stays blocked while only the view changes', async () => {
  const { NoRepeat } = await import('./norepeat.js');
  const nr = new NoRepeat();
  const p = { where: { x: 0, y: 64, z: 0, mc_day: 1 }, inventory: { log: 1 }, blocks: { grass_block: {} } };
  nr.record('craft', { item: 't' }, { ok: false, reason: 'needs_missing', missing: ['ingredients'] }, p);
  const morePlantsSeen = { ...p, blocks: { grass_block: {}, poppy: {} } };
  assert.ok(nr.blocked('craft', { item: 't' }, morePlantsSeen), 'seeing a new flower does not unblock a craft');
  assert.equal(nr.blocked('craft', { item: 't' }, { ...p, inventory: { log: 2 } }), null, 'carrying more does');
  nr.record('collect', { block: 'x' }, { ok: false, reason: 'not_found' }, p);
  assert.equal(nr.blocked('collect', { block: 'x' }, morePlantsSeen), null, 'seeing new blocks unblocks a search');
});

test('the Planner keeps working while the Director thinks', async () => {
  const log = new EventLog(':memory:', { lifeId: 't' });
  const body = new FakeBody({ skills: { eat: () => ({ ok: true }) } });
  let release; let directorCalls = 0;
  const queue = fakeQueue({ director: () => goalAnswer(), planner: () => act('eat') });
  const call = queue.call.bind(queue);
  queue.call = async (role, req, o) => {
    if (decides({ role }) && ++directorCalls === 3) await new Promise((r) => { release = r; }); // the daily review takes long
    return call(role, req, o);
  };
  const mind = new Mind({ log, queue, body: body.link, character, skills: SKILLS, timing: { ...FAST, directorGapMs: 0 } }).start();
  await until(() => kinds(log).includes('action_result'));
  mind.onHeartbeat({ where: { mc_day: 1 } }); mind.onHeartbeat({ where: { mc_day: 2 } }); // a new day wakes the Director
  await until(() => directorCalls === 3);
  const before = log.recent(1000, 'action_result').length;
  await until(() => log.recent(1000, 'action_result').length >= before + 3);
  release();
  await mind.stop();
});

test('digging a spot that is already empty stays blocked while it picks up drops', async () => {
  const { NoRepeat } = await import('./norepeat.js');
  const nr = new NoRepeat([{ name: 'dig', retry_when: [] }, { name: 'craft', retry_when: ['inventory'] }]);
  const p = { where: { x: 0, y: 64, z: 0, mc_day: 1 }, inventory: { dirt: 1 }, blocks: {} };
  nr.record('dig', { x: 1, y: 2, z: 3 }, { ok: false, reason: 'needs_missing', missing: ['a block at 1 2 3 (it is air)'] }, p);
  assert.ok(nr.blocked('dig', { x: 1, y: 2, z: 3 }, { ...p, inventory: { dirt: 5, cobblestone: 2 } }), 'picking up drops changes nothing for an empty spot');
  assert.equal(nr.blocked('dig', { x: 1, y: 2, z: 3 }, { ...p, where: { ...p.where, mc_day: 2 } }), null, 'a new day does');
  nr.record('craft', { item: 't' }, { ok: false, reason: 'needs_missing', missing: ['ingredients'] }, p);
  assert.equal(nr.blocked('craft', { item: 't' }, { ...p, inventory: { dirt: 2 } }), null, 'a craft is unblocked by carrying more');
});

test('an action cut off by a danger reflex is blocked for a while, wherever it stands', async () => {
  const { NoRepeat, DANGER_MS } = await import('./norepeat.js');
  let now = 1000;
  const nr = new NoRepeat([], () => now);
  const p = { where: { x: 0, y: 64, z: 0, mc_day: 1 }, inventory: {}, blocks: {} };
  nr.record('dig', { x: 1, y: 2, z: 3 }, { ok: false, reason: 'interrupted', details: { by: 'self_preservation' } }, p);
  const far = { ...p, where: { ...p.where, x: 40 }, inventory: { dirt: 3 } };
  assert.equal(nr.blocked('dig', { x: 1, y: 2, z: 3 }, far)?.by, 'self_preservation', 'running away does not unblock it');
  assert.equal(nr.list(far).length, 1);
  nr.record('go_to', { x: 1, y: 2, z: 3 }, { ok: false, reason: 'interrupted', details: { by: 'action:dig' } }, p);
  assert.equal(nr.blocked('go_to', { x: 1, y: 2, z: 3 }, p), null, 'being replaced by its own next action is not a danger');
  now += DANGER_MS + 1;
  assert.equal(nr.blocked('dig', { x: 1, y: 2, z: 3 }, far), null, 'after a while it may try again');
});

test('the mind waits for a reflex to finish and tells the Planner what it did', async () => {
  const log = new EventLog(':memory:', { lifeId: 't' });
  let finishedAt = 0;
  const body = new FakeBody({ skills: {
    collect: (a, b) => {
      b.event('reflex_started', { reflex: 'self_preservation' });
      setTimeout(() => { finishedAt = Date.now(); b.event('reflex_finished', { reflex: 'self_preservation', said: 'Nothing to fight a creeper with, getting away!\n' }); }, 300);
      return { ok: false, reason: 'interrupted', details: { by: 'self_preservation' } };
    },
    look_around: () => ({ ok: true }),
  } });
  let n = 0;
  const plannerAt = [];
  const queue = fakeQueue({ director: () => goalAnswer(), planner: (q) => { plannerAt.push(Date.now()); return ++n === 1 ? act('collect', { block: 'stuff' }) : act('look_around'); } });
  const mind = new Mind({ log, queue, body: body.link, character, skills: SKILLS, timing: FAST }).start();
  await until(() => n >= 2);
  await mind.stop();
  const r = log.recent(1000, 'action_result').find((e) => e.details.skill === 'collect');
  assert.equal(r.details.details.reflex_said, 'Nothing to fight a creeper with, getting away!');
  assert.ok(plannerAt[1] >= finishedAt && finishedAt > 0, 'no new choice while the reflex runs');
  const prompt = queue.calls.filter((c) => c.role === 'planner')[1].req.messages[1].content;
  assert.match(prompt, /self_preservation reflex took over and said: "Nothing to fight a creeper with/);
  assert.match(prompt, /cut off by the self_preservation reflex/);
});

/** A mind whose go_to runs until it is stopped, as the real body's does. */
function walking(planner, over = {}) {
  const log = new EventLog(':memory:', { lifeId: 't' });
  let end; let stops = 0;
  const body = new FakeBody({ skills: {
    go_to: () => new Promise((r) => { end = r; }), flee: () => ({ ok: true }), look_around: () => ({ ok: true }),
  } });
  const stop = body.link.stop.bind(body.link);
  body.link.stop = () => { stops++; end?.({ ok: false, reason: 'stopped' }); return stop(); };
  const queue = fakeQueue({ director: () => goalAnswer(), planner });
  const mind = new Mind({ log, queue, body: body.link, character, skills: [...SKILLS, { name: 'flee', args: {}, description: 'test', timeout_s: 5 }], timing: { ...FAST, alertGapMs: 0, ...over } }).start();
  return { log, body, queue, mind, end: (r) => end(r), stops: () => stops };
}
const promptOf = (c) => c.req.messages[1].content;

test('danger during an action: the Planner is asked at once, and its new choice replaces the action', async () => {
  const w = walking((q) => (/# Running now/.test(promptOf(q.calls.at(-1))) ? act('flee') : act('go_to', { x: 9, y: 64, z: 9 })));
  await until(() => w.mind.state.action?.skill === 'go_to');
  w.body.event('danger', { creature: 'spider', distance: 8, x: 1, y: 64, z: 1 });
  await until(() => w.log.recent(50, 'action_result').some((e) => e.details.skill === 'flee'));
  w.body.crash(); await w.mind.stop(50);
  const results = w.log.recent(50, 'action_result').map((e) => `${e.details.skill}:${e.details.reason ?? 'ok'}`);
  assert.deepEqual(results.slice(0, 2), ['go_to:stopped', 'flee:ok']);
  assert.match(promptOf(w.queue.calls.find((c) => /# Running now/.test(promptOf(c)))), /a spider came into sight, 8 blocks away/);
  assert.equal(traceActions(w.log).untraced.length, 0);
});

test('danger during an action: the Planner may carry on, and the action is not disturbed', async () => {
  const w = walking(() => act('go_to', { x: 9, y: 64, z: 9 }));
  await until(() => w.mind.state.action?.skill === 'go_to');
  w.body.event('damaged', { amount: 2, health: 18, cause: 'magic', by: 'witch', from: 'north' });
  await until(() => kinds(w.log).includes('action_kept'));
  assert.equal(w.stops(), 0);
  assert.match(promptOf(w.queue.calls.at(-1)), /lost 2 health \(magic\) by a witch to the north, 18 left/);
  w.end({ ok: true });
  await until(() => kinds(w.log).includes('action_result'));
  w.body.crash(); await w.mind.stop(50);
  assert.equal(w.log.recent(50, 'action_chosen').length <= 2, true);
});

test('after a death the Planner knows the place, the cause and what was dropped, also after a restart', async () => {
  const w = walking(() => act('look_around'));
  await until(() => kinds(w.log).includes('action_result'));
  const where = { x: 500, y: 70, z: 0, dimension: 'overworld', mc_day: 1, mc_time: 900 };
  for (const details of [{ message: 'Testa was slain by Spider' }, { carried: { bread: 3 } }]) {
    w.log.append({ source: 'body', kind: 'death', details, where });
    w.body.link.receive({ type: 'event', kind: 'death', details, where });
  }
  const n = w.queue.calls.length;
  await until(() => w.queue.calls.slice(n + 1).some((c) => c.role === 'planner' && /slain by Spider\. It dropped there: bread x3/.test(promptOf(c))));
  w.body.crash(); await w.mind.stop(50);
  const again = new Mind({ log: w.log, queue: w.queue, body: new FakeBody().link, character, skills: SKILLS, timing: FAST });
  again.restore();
  assert.match(again.deaths.describe({ x: 0, y: 64, z: 0, dimension: 'overworld', mc_day: 1 })[0], /slain by Spider\. It dropped there: bread x3/);
});

test('a second look from the same place is blocked, whatever flickers in and out of sight, until the light changes', async () => {
  const log = new EventLog(':memory:', { lifeId: 't' }); let looks = 0; let n = 0;
  const body = new FakeBody({ skills: { look_around: () => { looks++; return { ok: true }; } } });
  const queue = fakeQueue({ director: () => goalAnswer(), planner: () => { n++; return act('look_around'); } });
  const mind = new Mind({ log, queue, body: body.link, character, skills: SKILLS, timing: FAST }).start();
  await until(() => n >= 4);
  assert.equal(looks, 1); assert.equal(log.recent(50, 'action_blocked')[0].details.failed_because, 'nothing_new');
  body.perception.blocks.new_block = { count: 1, nearest: { x: 1, y: 60, z: 1, distance: 3 } };
  const m = n; await until(() => n >= m + 4); assert.equal(looks, 1);
  body.perception.is_day = !body.perception.is_day;
  await until(() => looks === 2);
  await mind.stop();
});

test('one look in a chest holds good until somebody has been at it, a word was said, or time has passed', async () => {
  const { NoRepeat, CHEST_MS } = await import('./norepeat.js'); let t = 0; const r = new NoRepeat([], () => t); const at = { x: 5, y: 64, z: 5 }; const p = { where: { x: 4, y: 64, z: 4, mc_day: 1 }, inventory: {}, entities: [] };
  const look = () => r.record('look_in', at, { ok: true }, p); look(); assert.equal(r.blocked('look_in', at, { ...p, inventory: { coal: 2 } }).reason, 'same_chest'); assert.equal(r.blocked('look_in', { ...at, x: 9 }, p), null);
  assert.equal(r.blocked('look_in', at, { ...p, entities: [{ kind: 'player', name: 'Ola', x: 7, y: 64, z: 5 }] }), null); assert.equal(r.blocked('look_in', at, p), null);
  look(); r.chestsChanged(); assert.equal(r.blocked('look_in', at, p), null); look(); t = CHEST_MS + 1; assert.equal(r.blocked('look_in', at, p), null);
  const wool = { item: 'black_wool', count: 2 }; r.record('take', wool, { ok: false, reason: 'not_found' }, p); assert.equal(r.blocked('take', wool, { ...p, inventory: { coal: 9 } }).reason, 'same_chest'); assert.equal(r.blocked('take', { item: 'coal' }, p), null);
  assert.equal(r.blocked('take', wool, { ...p, where: { ...p.where, x: 60 } }), null, 'other chests stand there'); assert.equal(r.blocked('take', wool, p).reason, 'same_chest');
});

test('when nothing comes of a project the Director is told, with the facts, and decides', async () => {
  const log = new EventLog(':memory:', { lifeId: 't' }); let directed = 0; let n = 0;
  const body = new FakeBody({ skills: { eat: () => ({ ok: true }) } });
  const queue = fakeQueue({ director: () => goalAnswer({ project: `p${++directed}`, keep_goal: directed > 1 }), planner: () => { n++; return act('eat'); } });
  const mind = new Mind({ log, queue, body: body.link, character, skills: SKILLS, timing: { ...FAST, stallMs: 60 } }).start();
  await until(() => directed >= 2);
  await mind.stop();
  const s = log.recent(50, 'project_stalled').at(-1);
  assert.match(s.details.tries.join(), /eat/);
  const asked = queue.calls.filter((c) => decides(c))[2].req.messages[1].content;
  assert.match(asked, /nothing has come of the project "p1"/);
  assert.equal(log.recent(50, 'project_failed').length, 0, 'the code gives up nothing by itself');
});

test('while something comes of it, nobody is disturbed; and the thinking time comes from the configuration', async () => {
  const log = new EventLog(':memory:', { lifeId: 't' }); let n = 0;
  const body = new FakeBody({ skills: { collect: (a, b) => { b.perception.inventory.other = ++n; return { ok: true }; } } });
  const queue = fakeQueue({ director: () => goalAnswer(), planner: () => act('collect', { block: 'other' }) });
  queue.config = { roles: { director: { reasoning_effort: 'low' } } };
  const mind = new Mind({ log, queue, body: body.link, character, skills: SKILLS, timing: { ...FAST, stallMs: 30 } }).start();
  const t0 = Date.now(); await until(() => Date.now() - t0 > 200 && n > 5);
  await mind.stop();
  assert.equal(log.recent(50, 'project_stalled').length, 0);
  assert.equal(queue.calls.find((c) => decides(c)).req.reasoning_effort, 'low');
});

test('an action chosen while a reflex takes the body is dropped, and the Planner looks again afterwards', async () => {
  const log = new EventLog(':memory:', { lifeId: 't' }); let did = 0; let n = 0;
  const body = new FakeBody({ skills: { eat: () => { did++; return { ok: true }; } } });
  const queue = fakeQueue({ director: () => goalAnswer(), planner: () => act('eat') });
  const call = queue.call.bind(queue); let mind;
  queue.call = async (role, req, o) => { if (role === 'planner' && ++n === 1) mind.onBodyEvent('reflex_started', { reflex: 'self_preservation' }); return call(role, req, o); };
  mind = new Mind({ log, queue, body: body.link, character, skills: SKILLS, timing: FAST }).start();
  await until(() => log.recent(9, 'action_blocked').length === 1);
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(did, 0, 'the reflex keeps the body'); assert.equal(n, 1, 'and nobody chooses meanwhile');
  mind.onBodyEvent('reflex_finished', { reflex: 'self_preservation', said: 'away' });
  await until(() => did > 0);
  await mind.stop();
});

test('a finish test that is already met is asked again once', async () => {
  const log = new EventLog(':memory:', { lifeId: 't' }); let asked = 0;
  const body = new FakeBody({ skills: { eat: () => ({ ok: true }) } }); body.perception.inventory.stuff = 9;
  const queue = fakeQueue({ director: () => (++asked === 1 ? goalAnswer() : goalAnswer({ finish: fin('has_item', { item: 'stuff', count: 20 }) })), planner: () => act('eat') });
  const mind = new Mind({ log, queue, body: body.link, character, skills: SKILLS, timing: FAST }).start();
  await until(() => kinds(log).includes('action_result'));
  await mind.stop();
  assert.equal(asked, 2);
  assert.match(queue.calls.filter((c) => decides(c))[2].req.messages.at(-1).content, /already met/);
  assert.equal(log.recent(9, 'project_set').at(-1).details.finish.count, 20);
  assert.equal(log.recent(9, 'project_finished').length, 0);
});

const chest = (body, log, when, contents) => { // life.js logs what the body reports; the mind hears the same
  const d = { block: 'chest', x: 5, y: 64, z: 5, when, contents }; log.append({ source: 'body', kind: 'container_seen', details: d }); body.event('container_seen', d);
};
const planOf = (...parts) => parts.map(([what, finish]) => ({ what, finish }));
const start = (o) => new Mind({ character, skills: [...SKILLS, { name: 'build', args: { design: 'object', x: 'number', y: 'number', z: 'number', facing: 'string' }, description: 'test', timeout_s: 5 }], timing: FAST, ...o, body: o.body.link }).start();

test('a plan: what lies in its chest counts, the next part begins by itself, and a death takes only what it carried', async () => {
  const log = new EventLog(':memory:', { lifeId: 't' });
  const body = new FakeBody({ skills: { collect: (a, b) => { b.perception.inventory[a.block] = (b.perception.inventory[a.block] ?? 0) + 100; return { ok: true }; }, eat: () => ({ ok: true }) } });
  const parts = planOf(['the first lot', fin('owns_item', { item: 'aa', count: 300 })], ['the second lot', fin('owns_item', { item: 'bb', count: 200 })], ['the rest', fin('has_item', { item: 'cc', count: 1 })]);
  let directed = 0;
  const queue = fakeQueue({ director: () => (++directed === 1 ? goalAnswer({ plan: parts }) : keepAnswer()),
    planner: (q) => { const t = q.calls.at(-1).req.messages[1].content; return /# Project: the part being worked on\nthe first/.test(t) ? act('collect', { block: 'aa' }) : /worked on\nthe second/.test(t) ? act('collect', { block: 'bb' }) : act('eat'); } });
  const mind = start({ log, queue, body });
  await until(() => log.recent(9, 'project_set').length >= 2);
  assert.equal(directed, 1, 'the plan goes on without asking again');
  chest(body, log, 'opened', {}); body.perception.inventory.aa = 0; chest(body, log, 'closed', { aa: 300 }); // put away
  await until(() => log.recent(9, 'project_set').length >= 3);
  await until(() => /worked on\nthe rest/.test(queue.calls.filter((c) => c.role === 'planner').at(-1).req.messages[1].content)); // asked since then
  const said = queue.calls.filter((c) => c.role === 'planner').at(-1).req.messages[1].content;
  assert.match(said, /1\. the first lot\n   DONE/); assert.match(said, /chest at 5 64 5.*300 aa/);
  body.perception.inventory = {}; body.event('death', { message: 'gone' });
  await until(() => log.recent(9, 'plan_kept').length === 1);
  const asked = queue.calls.filter((c) => decides(c)).at(-1).req.messages[1].content;
  assert.match(asked, /has 300 of 300 aa \(carries 0, 300 in chests\)/); assert.match(asked, /has 0 of 200 bb/);
  assert.equal(mind.state.project.project, 'the rest');
  await mind.stop();
  const again = new Mind({ log, queue, body: new FakeBody().link, character, skills: SKILLS, timing: FAST }); again.restore();
  assert.deepEqual(again.state.plan.parts.map((p) => !!p.done), [true, true, false], 'a restart knows what was done');
  assert.equal(again.possessions.stored('aa'), 300);
  assert.equal(again.wakeDirector, null);
  assert.equal(traceActions(log).untraced.length, 0);
});

test('a part that was lost can be done again, and a plan whose parts are all done wakes the Director', async () => {
  const log = new EventLog(':memory:', { lifeId: 't' }); let n = 0;
  const body = new FakeBody({ skills: { collect: (a, b) => { b.perception.inventory.aa = 5; return { ok: true }; }, eat: () => ({ ok: true }) } });
  const queue = fakeQueue({ director: () => (++n === 1 ? goalAnswer({ plan: planOf(['one', fin('has_item', { item: 'aa', count: 5 })], ['two', fin('has_item', { item: 'bb', count: 1 })]) }) : n === 2 ? keepAnswer([1]) : goalAnswer({ keep_goal: true })),
    planner: (q) => act(/worked on\none/.test(q.calls.at(-1).req.messages[1].content) ? 'collect' : 'eat', {}) });
  const mind = start({ log, queue, body });
  await until(() => mind.state.project?.project === 'two');
  body.perception.inventory = {}; body.event('death', {});
  await until(() => log.recent(9, 'project_set').length >= 4);
  assert.deepEqual(log.recent(9, 'project_set').map((e) => e.details.project), ['one', 'two', 'one', 'two']);
  body.perception.inventory.bb = 1;
  await until(() => n >= 3);
  await mind.stop();
  assert.match(log.recent(3, 'director_woke').at(-1).details.trigger, /every part of the plan .* is done/);
});

test('a design is completed, measured and settled before the plan counts; the Planner only says build; done means every block', async () => {
  const log = new EventLog(':memory:', { lifeId: 't' }); let right = 0; let sent = null;
  const survey = ({ design }) => (design.size ? { questions: [], loaded: true, total: 40, right, parts: {}, needs: right < 40 ? { aa: 40 - right } : {}, clear: 7, wet: 0, no_ground: 0, ground: [64, 64], floor_y: 64, built: right === 40 } : { questions: ['How large (size)?'], format: 'FORMAT' });
  const body = new FakeBody({ survey, skills: { build: (a) => { sent = a; right += 20; return { ok: right === 40, reason: 'not_finished', details: { placed: 20 } }; } } });
  const design = (d) => ({ design_json: JSON.stringify(d), x: 1, y: 64, z: 2, facing: 'south' });
  const plan = planOf(['put it up', fin('built')]);
  const queue = fakeQueue({ director: () => goalAnswer({ design: design({ kind: 'k', size: 1 }), plan }), planner: () => act('build', {}) });
  const mind = start({ log, queue, body });
  await until(() => log.recent(9, 'project_finished').length === 1);
  await mind.stop();
  const d = queue.calls.filter((c) => decides(c));
  assert.equal(queue.drawings, 2, 'drawn, looked at, and kept when it was measured');
  assert.match(d[2].req.messages.at(-1).content, /40 aa \(has 0, 40 short\)[^]*7 blocks stand in its way/);
  assert.equal(log.recent(9, 'plan_set').at(-1).details.design.design.size, 1);
  assert.deepEqual({ ...sent, _build_id: 0 }, { _stores: [], design: { kind: 'k', size: 1 }, x: 1, y: 64, z: 2, facing: 'south', _build_id: 0 });
  assert.equal(log.recent(9, 'project_finished').at(-1).details.evidence, 'all 40 blocks of the design stand');
  assert.equal(log.recent(9, 'action_result').filter((e) => e.details.skill === 'build').length, 2, 'half was not enough');
});

test('a goal without a plan, from before there were plans, gets one while the work goes on', () => {
  const log = new EventLog(':memory:', { lifeId: 't' });
  const g = log.append({ source: 'mind', kind: 'goal_set', details: { goal: 'g', reason: 'r' } });
  log.append({ source: 'mind', kind: 'project_set', details: { project: 'p', finish: fin('slept'), goal_id: g }, cause_id: g });
  const mind = new Mind({ log, queue: {}, body: new FakeBody().link, character, skills: SKILLS, timing: FAST }); mind.restore();
  assert.equal(mind.state.project.state, 'open'); assert.match(mind.wakeDirector.why, /no plan yet/);
});

test('a part that asks for something the game does not have is asked again, with the names that come close', async () => {
  const log = new EventLog(':memory:', { lifeId: 't' }); let n = 0;
  const body = new FakeBody({ skills: { eat: () => ({ ok: true }) } }); body.unknown = [{ name: 'dye', close: ['red_dye', 'blue_dye'] }];
  const queue = fakeQueue({ director: () => goalAnswer({ finish: fin('has_item', { item: ++n === 1 ? 'dye' : 'red_dye', count: 1 }) }), planner: () => act('eat') });
  const mind = start({ log, queue, body });
  await until(() => log.recent(9, 'project_set').length === 1);
  await mind.stop();
  assert.match(queue.calls[2].req.messages.at(-1).content, /nothing called "dye".*red_dye, blue_dye/);
  assert.equal(mind.state.project.finish.item, 'red_dye');
});

test('after a death far away a new plan keeps the design and what stands of it', async () => {
  const log = new EventLog(':memory:', { lifeId: 't' }); let near = true; let n = 0;
  const survey = () => (near ? { questions: [], loaded: true, total: 40, right: 30, parts: {}, needs: { aa: 10 }, clear: 0, built: false } : { questions: [], loaded: false });
  const body = new FakeBody({ survey, skills: { eat: () => ({ ok: true }) } });
  const design = { design_json: '{"kind":"k"}', x: 1, y: 64, z: 2, facing: 'south' };
  const queue = fakeQueue({ director: () => (++n <= 2 ? goalAnswer({ design, plan: planOf(['put it up', fin('built')]) }) : goalAnswer({ keep_goal: true, keep_design: true, plan: planOf(['get the rest', fin('materials_ready')], ['put it up', fin('built')]) })), planner: () => act('eat') });
  const mind = start({ log, queue, body });
  await until(() => log.recent(9, 'plan_set').length === 1);
  near = false; body.event('death', { message: 'gone' });
  await until(() => log.recent(9, 'plan_set').length === 2);
  await mind.stop();
  assert.equal(n, 3, 'it is not asked to measure from afar');
  assert.deepEqual(mind.state.plan.design, { design: { kind: 'k' }, x: 1, y: 64, z: 2, facing: 'south' });
  assert.match(queue.calls.filter((c) => c.role === 'planner').at(-1).req.messages[1].content, /30 of its 40 blocks stand/);
});

test('one wrong material: the Planner names the one it has, the Strategist puts it in, and nothing is drawn anew', async () => {
  const log = new EventLog(':memory:', { lifeId: 't' }); let n = 0;
  const survey = () => ({ questions: [], loaded: true, total: 40, right: 30, parts: {}, needs: { dark_oak_stairs: 10 }, clear: 0, built: false });
  const body = new FakeBody({ survey, skills: { build: () => ({ ok: false, reason: 'not_finished', details: { out_of: 'dark_oak_stairs' } }) } }); body.perception.inventory = { oak_stairs: 20 };
  const design = { design_json: '{"kind":"k","roof":"dark_oak_stairs","walls":"stone"}', x: 1, y: 64, z: 2, facing: 'south' };
  const queue = fakeQueue({ director: () => (++n <= 2 ? goalAnswer({ design, plan: planOf(['put it up', fin('built')]) }) : goalAnswer({ keep_goal: true, keep_plan: true, plan: [], other_blocks: [{ drawn: 'dark_oak_stairs', instead: 'oak_stairs' }] })), planner: () => act('build', { design: { kind: 'k', roof: 'oak_stairs', walls: 'dirt' }, x: 1, y: 64, z: 2, facing: 'south' }) });
  const mind = start({ log, queue, body });
  await until(() => log.recent(9, 'plan_set').length === 2);
  await mind.stop();
  assert.match(log.recent(20, 'director_woke').map((e) => e.details.trigger).join(), /dark_oak_stairs, of which it owns none, while it owns oak_stairs/);
  assert.deepEqual(mind.state.plan.design, { design: { kind: 'k', roof: 'oak_stairs', walls: 'stone' }, x: 1, y: 64, z: 2, facing: 'south' });
  assert.deepEqual(mind.state.plan.parts.map((x) => x.what), ['put it up']); assert.equal(n, 3);
});

test('a design drawn anew and then kept is the new one, with its wish, not the one from before', async () => {
  const log = new EventLog(':memory:', { lifeId: 't' }); let n = 0; const at = { x: 1, y: 64, z: 2, facing: 'south' };
  const survey = ({ design }) => ({ questions: design.kind === 'new' && design.odd ? ['Where?'] : [], loaded: true, total: 40, right: 0, parts: {}, needs: { aa: 10 }, clear: 0, built: false });
  const body = new FakeBody({ survey, skills: { eat: () => ({ ok: true }) } }); const plan = planOf(['put it up', fin('built')]);
  const answers = [() => goalAnswer({ design: { design_json: '{"kind":"old"}', ...at }, plan }), () => goalAnswer({ design: { design_json: '{"kind":"old"}', ...at }, plan }),
    () => goalAnswer({ keep_goal: true, design: { wish: 'round and bright', design_json: '{"kind":"new","odd":1}', ...at }, plan }), () => goalAnswer({ keep_goal: true, design: { wish: 'round and bright', design_json: '{"kind":"new"}', ...at }, plan })];
  const queue = fakeQueue({ director: () => (answers[n++] ?? (() => goalAnswer({ keep_goal: true, keep_design: true, design: null, plan })))(), planner: () => act('eat') });
  const mind = start({ log, queue, body }); await until(() => log.recent(9, 'plan_set').length === 1);
  body.event('death', { message: 'gone' }); await until(() => log.recent(9, 'plan_set').length === 2); await mind.stop();
  assert.equal(mind.state.plan.design.design.kind, 'new'); assert.equal(mind.state.plan.wish, 'round and bright');
});

test('a building drawn without a wish is kept only after it was asked once how it should be', async () => {
  const log = new EventLog(':memory:', { lifeId: 't' }); let n = 0; const design = { design_json: '{"kind":"building"}', x: 1, y: 64, z: 2, facing: 'south' }; const plan = planOf(['put it up', fin('built')]);
  const survey = () => ({ questions: [], loaded: true, total: 40, right: 2, parts: {}, needs: { aa: 10 }, clear: 0, built: false }); const body = new FakeBody({ survey, skills: { eat: () => ({ ok: true }) } });
  const queue = fakeQueue({ director: () => (++n <= 2 ? goalAnswer({ design, plan }) : keepAnswer()), planner: () => act('eat') });
  const mind = start({ log, queue, body }); await until(() => log.recent(9, 'plan_set').length === 1);
  await until(() => mind.survey?.loaded); mind.state.plan.wish = null; body.event('death', { message: 'gone' }); await until(() => log.recent(9, 'plan_kept').length === 1);
  body.event('death', { message: 'gone' }); await until(() => log.recent(9, 'plan_kept').length === 2); await mind.stop();
  assert.equal(log.recent(20, 'model_answer_invalid').filter((e) => /ever having said how it should be/.test(e.details.problem)).length, 1);
});

test('whoever plans sees how its building looks, and is told once when nobody could get into it', async () => {
  const log = new EventLog(':memory:', { lifeId: 't' }); let n = 0; const design = { design_json: '{"kind":"building"}', x: 1, y: 64, z: 2, facing: 'south' }; const plan = planOf(['put it up', fin('built')]); let drawnOnce = false;
  const survey = (a) => (a.look ? { questions: [], picture: 'THE PICTURE', shut: drawnOnce } : { questions: [], loaded: true, total: 40, right: 2, parts: {}, needs: { aa: 10 }, clear: 0, built: false });
  const queue = fakeQueue({ director: () => { if (++n > 2) return keepAnswer(); if (n === 2) drawnOnce = true; return goalAnswer({ design, plan }); }, planner: () => act('eat') });
  const mind = start({ log, queue, body: new FakeBody({ survey, skills: { eat: () => ({ ok: true }) } }) });
  await until(() => log.recent(20, 'plan_kept').length >= 1); await mind.stop();
  assert.equal(log.recent(50, 'director_woke').filter((e) => /nobody could get into the building/.test(e.details.trigger)).length, 1);
  assert.match(queue.calls.filter((c) => decides(c)).at(-1).req.messages[1].content, /How the drawing looks:[^]*THE PICTURE/);
});

test('several goals: one is put aside with its plan and taken up again where it stopped, also after a restart', async () => {
  const log = new EventLog(':memory:', { lifeId: 't' }); let n = 0; let first = null;
  const body = new FakeBody({ skills: { eat: () => ({ ok: true }) } });
  const two = planOf(['a', fin('has_item', { item: 'aa', count: 1 })], ['b', fin('has_item', { item: 'bb', count: 1 })]);
  const answers = [
    () => goalAnswer({ goal: 'one', lasts: 'weeks', gives_up: 'time', plan: two, wants: [{ goal: 'some day', reason: 'r', gives_up: 'x', lasts: 'whim' }], willing: 0.4, willing_why: 'busy' }),
    () => { first = log.recent(9, 'goal_set')[0].id; return goalAnswer({ goal: 'two', lasts: 'whim', old_goal: 'later', old_goal_why: 'tired of it', plan: planOf(['c', fin('has_item', { item: 'cc', count: 1 })]) }); },
    () => goalAnswer({ keep_goal: false, goal_id: first, old_goal: 'finished', keep_plan: true, plan: [] }),
    () => goalAnswer({ keep_goal: false, goal_id: first, goal: 'one', old_goal: 'dropped', old_goal_why: 'silly', keep_plan: true, plan: [] }),
  ];
  const queue = fakeQueue({ director: () => (answers[n++] ?? (() => keepAnswer()))(), planner: () => act('eat') });
  const mind = start({ log, queue, body });
  await until(() => log.recent(9, 'project_set').length === 1);
  body.perception.inventory.aa = 1;
  await until(() => log.recent(9, 'plan_part_done').length + log.recent(9, 'project_finished').length === 1);
  body.event('death', { message: 'x' }); await until(() => mind.state.goal?.goal === 'two');
  body.event('death', { message: 'y' }); await until(() => mind.state.goal?.goal === 'one');
  await until(() => mind.state.project?.project === 'b' && mind.state.project.state === 'open');
  await mind.stop();
  assert.match(log.recent(9, 'model_answer_invalid')[0].details.problem, /not finished/, 'the game shows when a goal is reached, not the model');
  assert.deepEqual(log.recent(1, 'goal_dropped')[0].details.why, 'silly');
  assert.deepEqual(mind.state.goals.map((g) => g.goal).sort(), ['one', 'some day']);
  assert.equal(mind.state.plan.parts[0].done != null, true, 'what was done of it still is');
  assert.equal(traceActions(log).untraced.length, 0);
  const again = new Mind({ log, queue, body: body.link, character, skills: SKILLS, timing: FAST }); again.restore();
  assert.equal(again.state.goal.goal, 'one'); assert.equal(again.state.goal.gives_up, 'time');
  assert.equal(again.state.goals.length, 2); assert.equal(again.state.willing.willing, 0.4);
  assert.equal(again.state.plan.parts[0].done != null, true); assert.equal(again.state.project.project, 'b');
});

test('the exact input of a decision is saved before it, and gives the same request again', async () => {
  const log = new EventLog(':memory:', { lifeId: 't' }); const body = new FakeBody({ skills: { eat: () => ({ ok: true }) } });
  const queue = fakeQueue({ director: () => goalAnswer(), planner: () => act('eat') });
  const mind = start({ log, queue, body }); await until(() => kinds(log).includes('goal_set')); await mind.stop();
  const e = log.recent(9, 'choice_input')[0];
  assert.ok(e.id < log.recent(9, 'goal_set')[0].id);
  assert.deepEqual(choiceMessages(e.details), queue.calls[0].req.messages.slice(0, 2));
  assert.ok(!queue.calls.some((c) => /choice_input/.test(c.req.messages[1].content)));
});

test('mending the same building over and over is not progress: the Director is told', async () => {
  const log = new EventLog(':memory:', { lifeId: 't' });
  const survey = () => ({ questions: [], loaded: true, total: 40, right: 40, parts: {}, needs: {}, clear: 0, built: true });
  const body = new FakeBody({ survey, skills: { build: () => ({ ok: true, details: { placed: 1 } }) } });
  const design = { design_json: '{"kind":"k"}', x: 1, y: 64, z: 2, facing: 'south' };
  const queue = fakeQueue({ director: () => goalAnswer({ design, plan: planOf(['get well', fin('health_at_least', { count: 30 })], ['put it up', fin('built')]) }), planner: () => act('build') });
  const mind = start({ log, queue, body, timing: { ...FAST, stallMs: 60 } });
  await until(() => kinds(log).includes('project_stalled')); await mind.stop();
});

test('actions listed to follow run without asking again, and are dropped when one fails or danger turns up', async () => {
  const run = async (skills, list) => {
    const log = new EventLog(':memory:', { lifeId: 't' }); let asked = 0; const body = new FakeBody({ skills });
    const then = list.map((s) => ({ skill: s, args_json: '{}' }));
    const queue = fakeQueue({ director: () => goalAnswer(), planner: () => (++asked === 1 ? { ...act('eat'), then } : act('look_around')) });
    const mind = start({ log, queue, body }); await until(() => log.recent(99, 'action_chosen').some((e) => e.details.skill === 'look_around')); await mind.stop();
    const t = traceActions(log); assert.equal(t.untraced.length, 0);
    return log.recent(99, 'action_chosen').map((e) => `${e.details.skill}${e.details.follows ? '+' : ''}`).join(' ').split(' look_around')[0];
  };
  const ok = () => ({ ok: true });
  assert.equal(await run({ eat: ok, sleep: ok, collect: ok, look_around: ok }, ['sleep', 'collect']), 'eat sleep+ collect+');
  assert.equal(await run({ eat: ok, sleep: () => ({ ok: false, reason: 'not_found' }), look_around: ok }, ['sleep', 'collect']), 'eat sleep+');
  assert.equal(await run({ eat: (a, b) => { b.event('danger', { creature: 'x', distance: 5 }); return { ok: true }; }, look_around: ok }, ['sleep']), 'eat');
  assert.equal(await run({ eat: ok, look_around: ok }, ['nonsense', 'sleep']), 'eat');
});

test('while it sits out the night, the Director is told once, and a new project ends the sitting', async () => {
  const log = new EventLog(':memory:', { lifeId: 't' }); const woke = []; let sitting = 0;
  const body = new FakeBody({ skills: { eat: () => ({ ok: true }), shelter: async (a, b) => { sitting++; await until(() => b.requests.some((r) => r.name === 'stop')); return { ok: false, reason: 'interrupted' }; } } });
  const queue = fakeQueue({ director: () => goalAnswer({ goal: `g${woke.push(1)}`, project: `p${woke.length}` }), planner: () => (woke.length > 1 ? act('eat') : act('shelter', { until_light: true })) });
  const mind = start({ log, queue, body, timing: { directorGapMs: 0 } }); await until(() => sitting === 1);
  for (let i = 0; i < 3; i++) mind.onHeartbeat({ where: { mc_day: 1, mc_time: 13000 } });
  await until(() => log.recent(50, 'action_chosen').some((e) => e.details.skill === 'eat')); mind.onHeartbeat({ where: { mc_day: 1, mc_time: 14000 } });
  await mind.stop();
  assert.equal(log.recent(50, 'director_woke').filter((e) => /night has fallen/.test(e.details.trigger)).length, 1); assert.equal(sitting, 1);
});

test('what it does meanwhile is its own choice: the Planner is told it, and a new one ends sitting still', async () => {
  const log = new EventLog(':memory:', { lifeId: 't' }); let sitting = 0; let n = 0;
  const body = new FakeBody({ skills: { eat: () => ({ ok: true }), shelter: async (a, b) => { sitting++; await until(() => b.requests.some((r) => r.name === 'stop')); return { ok: false, reason: 'interrupted' }; } } });
  const queue = fakeQueue({ director: () => (n++ ? { ...keepAnswer(), meanwhile: { what: 'hum a tune', finish: fin('has_item', { item: 'song', count: 1 }) } } : goalAnswer()), planner: (q) => (/hum a tune/.test(q.calls.at(-1).req.messages[1].content) ? act('eat') : act('shelter', { until_light: true })) });
  const mind = start({ log, queue, body, timing: { directorGapMs: 0 } }); await until(() => sitting === 1);
  mind.onHeartbeat({ where: { mc_day: 1, mc_time: 13000 } });
  await until(() => log.recent(50, 'action_chosen').some((e) => e.details.skill === 'eat')); await mind.stop();
  assert.equal(log.recent(50, 'plan_kept').at(-1).details.meanwhile.what, 'hum a tune');
});

test('when the work for the night is done before the night is, the Director is asked for more, once', async () => {
  const log = new EventLog(':memory:', { lifeId: 't' }); let n = 0;
  const work = (item) => ({ what: `get ${item}`, finish: fin('has_item', { item, count: 1 }) });
  const body = new FakeBody({ skills: { eat: () => ({ ok: true }) } }); body.perception = { ...body.perception, inventory: {}, is_day: false, where: { ...body.perception.where, mc_time: 15000 } };
  const queue = fakeQueue({ director: () => (n++ ? { ...keepAnswer(), meanwhile: work('second') } : { ...goalAnswer(), meanwhile: work('first') }), planner: () => act('eat') });
  const mind = start({ log, queue, body, timing: { directorGapMs: 0 } }); await until(() => log.recent(50, 'action_chosen').length > 1);
  assert.equal(log.recent(50, 'director_woke').length, 1);
  body.perception.inventory = { first: 1 }; await until(() => log.recent(50, 'plan_kept').length === 1); const seen = log.recent(500, 'action_chosen').length;
  await until(() => log.recent(500, 'action_chosen').length > seen + 2); await mind.stop();
  assert.equal(log.recent(50, 'director_woke').length, 2); assert.match(log.recent(50, 'director_woke').at(-1).details.trigger, /is done .*light again/);
});
test('the work for the night cannot end with a design being built: it has none', async () => {
  const log = new EventLog(':memory:', { lifeId: 't' }); let n = 0;
  const queue = fakeQueue({ director: () => goalAnswer(), planner: () => act('eat') }); const call = queue.call.bind(queue);
  queue.call = async (role, req, o) => { const r = await call(role, req, o); if (req.response_format?.json_schema?.name !== 'plan') return r; return { text: JSON.stringify({ ...goalAnswer(), meanwhile: { what: 'm', finish: n++ ? fin('has_item', { item: 'x', count: 1 }) : fin('built') } }) }; };
  const mind = start({ log, queue, body: new FakeBody({ skills: { eat: () => ({ ok: true }) } }) }); await until(() => log.recent(50, 'plan_set').length === 1); await mind.stop();
  assert.match(log.recent(50, 'model_answer_invalid')[0].details.problem, /in meanwhile/); assert.equal(log.recent(50, 'plan_set')[0].details.meanwhile.finish.item, 'x');
});

test('sitting still in the night is asked about once while the work chosen for it waits, and not again at once', async () => {
  const log = new EventLog(':memory:', { lifeId: 't' }); let waits = 0;
  const body = new FakeBody({ skills: { wait: () => { waits++; return { ok: true }; }, eat: () => ({ ok: true }) } });
  body.perception = { ...body.perception, inventory: {}, is_day: false, walled_in: true, where: { ...body.perception.where, mc_time: 15000 } };
  const queue = fakeQueue({ director: () => ({ ...goalAnswer(), meanwhile: { what: 'm', finish: fin('has_item', { item: 'x', count: 1 }) } }), planner: () => ({ ...act('wait'), args_json: '{"seconds":60}', then: [{ skill: 'eat', args_json: '{}' }] }) });
  const mind = start({ log, queue, body }); await until(() => waits >= 2); await mind.stop();
  const blocked = log.recent(50, 'action_blocked').filter((e) => /not done/.test(e.details.failed_because)); assert.equal(blocked.length, 1);
  assert.ok(!log.recent(99, 'action_chosen').some((e) => e.details.skill === 'eat'), 'nothing follows a wait by itself while it is dark');
});

test('whoever is sick of sitting still is asked once for anything else, and may wait again if there is truly nothing', async () => {
  const log = new EventLog(':memory:', { lifeId: 't' });
  for (let m = 5; m > 0; m--) log.append({ source: 'mind', kind: 'action_result', details: { ok: true, skill: 'wait', args: {}, ms: 60_000 }, real_time: new Date(Date.now() - m * 60_000).toISOString() });
  let waited = 0;
  const body = new FakeBody({ skills: { wait: () => { waited++; return { ok: true }; } } });
  const queue = fakeQueue({ director: () => goalAnswer(), planner: () => act('wait', { seconds: 60 }) });
  const mind = new Mind({ log, queue, body: body.link, character: { ...character, temper: { drives: { curiosity: 1.4 } } }, skills: [...SKILLS, { name: 'wait', args: { seconds: 'number' }, description: 'test', timeout_s: 5 }], timing: FAST }).start();
  await until(() => waited >= 2); await mind.stop();
  assert.equal(log.recent(1000, 'action_blocked').filter((e) => /sick of sitting/.test(e.details.failed_because)).length, 1);
  assert.match(queue.calls.filter((c) => c.role === 'planner')[1].req.messages[1].content, /sick of it/);
  assert.equal(log.recent(1000, 'action_result').at(-1).details.details.no_tool, true);
});

test('what stands round its bed is written down when it is home and has changed, and told to the Director', async () => {
  const log = new EventLog(':memory:', { lifeId: 't' }); const bed = { x: 1, y: 64, z: 1 };
  log.append({ source: 'mind', kind: 'home_set', details: bed });
  const body = new FakeBody({ perception: { where: { mc_day: 3, mc_time: 1000, dimension: 'overworld', x: 0, y: 64, z: 0 } }, room: () => ({ loaded: true, closed: false, roof: false, open_sides: ['north'], outside: [] }), skills: { look_around: () => ({ ok: true }) } });
  const queue = fakeQueue({ director: () => goalAnswer(), planner: () => act('look_around') });
  const mind = new Mind({ log, queue, body: body.link, character, skills: SKILLS, timing: FAST }).start();
  await until(() => queue.calls.some((c) => c.role === 'planner')); await mind.stop();
  assert.equal(log.recent(1000, 'home_seen').length, 1);
  assert.match(queue.calls.find((c) => decides(c)).req.messages[1].content, /What stands round its bed\nIts bed at 1 64 1 stands in no closed room, as it saw it on day 3/);
});
