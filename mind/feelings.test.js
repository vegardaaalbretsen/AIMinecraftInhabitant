import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventLog } from './log.js';
import { allNeeds, drivesOf, mood } from './feelings.js';
import { goalsFrom } from './goals.js';

const setup = () => { let where = { mc_day: 1, mc_time: 0 }; const log = new EventLog(':memory:', { lifeId: 't', where: () => where }); return { log, at: (d, t = 0) => { where = { mc_day: d, mc_time: t }; return where; }, add: (kind, details = {}) => log.append({ source: 'body', kind, details }) }; };

test('events push the mood and time fades it; how strongly depends on the temperament', () => {
  const { log, at, add } = setup(); let w = at(3, 1000);
  assert.equal(mood(log, w).level, 0);
  add('death', { message: 'it fell' }); add('death', { carried: {} });
  const now = mood(log, w); assert.ok(now.level < -0.4 && now.level > -0.6, 'one death counts once'); assert.match(now.why[0], /died/);
  assert.ok(mood(log, w, { intensity: 0.5 }).level > now.level);
  w = at(4, 1000); assert.ok(mood(log, w).level > now.level / 4, 'a day later little is left');
  add('project_finished'); assert.ok(mood(log, w).level > 0);
});

test('drives rise with time, fall with events, and are felt as strongly as the character is made', () => {
  const { log, at, add } = setup(); add('first_impressions', { felt: [] }); add('project_finished'); add('person_met', { name: 'x' });
  const p = (d, inventory = {}) => ({ where: at(d), inventory });
  const fresh = allNeeds(p(1), { log }); assert.equal(fresh.curiosity.level, 0); assert.equal(fresh.company.level, 0); assert.equal(fresh.supplies.level, 1);
  const later = allNeeds(p(2), { log }); assert.equal(later.curiosity.level, 0.5); assert.equal(later.pride.level, 0.5); assert.equal(later.company.level, 0.33);
  assert.equal(allNeeds(p(2), { log, drives: { curiosity: 1.6, company: 0.3 } }).curiosity.level, 0.8);
  assert.equal(allNeeds(p(2, { bread: 8 }), { log, stored: { bread: 8, stone: 3 } }).supplies.level, 0.44);
  const none = setup(); assert.match(allNeeds({ where: none.at(30) }, { log: none.log }).company.why, /does not remember/, 'what was never recorded is not claimed');
  assert.deepEqual(drivesOf({ pride: 9, company: 'no' }), { supplies: 1, curiosity: 1, pride: 1.7, company: 1, comfort: 1, attachment: 1, fear: 1, beauty: 1 });
});

test('goals from before there could be several took each other\'s place', () => {
  const g = (id, details, kind = 'goal_set') => ({ id, kind, details });
  const old = goalsFrom([g(1, { goal: 'a' }), g(2, { goal: 'b' })]); assert.equal(old.open.length, 1); assert.equal(old.current.id, 2);
  const now = goalsFrom([g(2, { goal: 'b' }), g(3, { goal: 'c', lasts: 'whim' }), g(4, { goal: 'd', lasts: 'days', not_yet: true }), g(5, { goal_id: 3 }, 'goal_finished'), g(6, { goal_id: 2 }, 'goal_resumed')]);
  assert.deepEqual(now.open.map((x) => x.id), [2, 4]); assert.equal(now.current.id, 2);
});

test('sitting still gets dull, the sooner the more curious it is, and it wears off', () => {
  const log = new EventLog(':memory:', { lifeId: 't', where: () => ({ mc_day: 1, mc_time: 14000 }) }); const p = { where: { mc_day: 1, mc_time: 14000 }, inventory: {} };
  const dull = (d = {}) => allNeeds(p, { log, drives: d }).boredom;
  assert.equal(dull().level, 0);
  const sit = (ago, skill = 'wait') => log.append({ source: 'mind', kind: 'action_result', details: { ok: true, skill, ms: 60_000 }, real_time: new Date(Date.now() - ago * 60_000).toISOString() });
  sit(1); assert.ok(dull().level < 0.3, 'a minute is nothing'); sit(9, 'sleep'); assert.ok(dull().level < 0.3, 'nobody is bored asleep');
  for (const m of [2, 3, 4, 5]) sit(m);
  assert.ok(dull({ curiosity: 1.4 }).level > 0.6); assert.match(dull({ curiosity: 1.4 }).why, /sick of it/); assert.ok(dull({ curiosity: 0.5 }).level < 0.4);
  assert.match(mood(log, p.where).why.join(), /nothing to do/);
});

test('a bed under the open sky is felt, a closed room with its things in it is not', () => {
  const { log, at } = setup(); const p = { where: at(1, 0), inventory: {} }; const home = (h) => allNeeds(p, { log, home: h }).home;
  assert.equal(home(null), undefined);
  assert.ok(home({ closed: false, roof: false, open_sides: ['north', 'south', 'east', 'west'], outside: [{}, {}] }).level > 0.6);
  assert.equal(home({ closed: true, door: true, outside: [] }).level, 0); assert.ok(home({ closed: true, door: true, walls: { dirt: 9 }, outside: [] }).level > 0); assert.match(home({ closed: true, door: true, outside: [{}] }).why, /1 of its things/);
});
