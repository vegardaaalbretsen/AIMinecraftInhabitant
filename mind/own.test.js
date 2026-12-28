import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventLog } from './log.js';
import { ownPlaces, describeOwn, describeStakes, losses, wokeAt, satStill, describeHome } from './own.js';
import { hour, formatPerception } from './prompts.js';
import { sameGoal, describeGoals, goalsFrom } from './goals.js';

const at = (mc_day, x, z, y = 64) => ({ mc_day, mc_time: 1000, dimension: 'overworld', x, y, z });
function life() {
  const log = new EventLog(':memory:', { lifeId: 't' });
  const did = (where, skill, args, more = {}) => log.append({ source: 'mind', kind: 'action_result', details: { ok: true, skill, args, gained: {}, lost: {}, ...more }, where });
  return { log, did, event: (kind, where, details = {}) => log.append({ source: 'body', kind, details, where }) };
}

test('its places are where things of its own stand, and a chest it filled long ago is not forgotten', () => {
  const { log, did, event } = life();
  did(at(1, 0, 0), 'place', { block: 'chest', x: 1, y: 64, z: 0 }); did(at(1, 0, 0), 'place', { block: 'furnace', x: 3, y: 64, z: 0 });
  did(at(2, 0, 0), 'store', { item: 'coal' }, { lost: { coal: 9 } }); did(at(2, 0, 0), 'take', { item: 'coal' }, { gained: { coal: 2 } });
  for (let i = 0; i < 9; i++) event('block_placed', at(5, 300, 0), { x: 300 + i, y: 64, z: 0, block: 'stone' });
  for (let i = 0; i < 9; i++) did(at(6, 900, 0), 'place', { block: 'dirt', x: 900 + i, y: 64, z: 0 }); // only closed itself in
  did(at(6, 600, 0), 'place', { block: 'crafting_table', x: 600, y: 64, z: 0 }); did(at(6, 600, 0), 'dig', { x: 600, y: 64, z: 0 });
  const p = ownPlaces(log);
  assert.deepEqual(p.map((x) => [x.x, x.last]), [[304, 5], [2, 2]]);
  assert.match(describeOwn(p, at(6, 0, 0)), /at 1 64 0 it left 7 coal/);
  assert.doesNotMatch(describeOwn(p, at(6, 0, 0), new Set(['1,64,0'])), /it left/);
});

test('a death is told with what it costs and what came of going back', () => {
  const { log, did, event } = life();
  event('death', at(1, 100, 0), { message: 'x' }); event('death', at(1, 100, 0), { carried: { coal: 5, stick: 5 } }); event('respawned', at(1, 100, 0));
  event('spawned', at(1, 2, 1)); event('death_place_visited', at(1, 100, 0), { x: 100, y: 64, z: 0 }); did(at(1, 100, 0), 'pick_up', { item: 'coal' }, { gained: { coal: 5 } });
  event('death', at(2, 50, 0), { carried: { coal: 5 } });
  assert.deepEqual(losses(log).map((l) => [l.back, l.regained]), [[true, 5], [false, 0]]);
  assert.deepEqual(wokeAt(log).x, 2);
  const s = describeStakes({ p: { where: at(2, 40, 0), inventory: { coal: 3 } }, bed: null, places: [], lost: losses(log), woke: wokeAt(log) });
  assert.match(s, /drop the 3 things.*wake where everybody starts.*near 2 64 1, 38 blocks.*died 2 times.*5 of 15 things/s);
});

test('a goal left lying says since when', () => {
  const set = (id, mc_day, details) => ({ id, kind: 'goal_set', mc_day, details: { goal: `g${id}`, reason: 'r', lasts: 'days', ...details } });
  const g = goalsFrom([set(1, 3, {}), set(2, 5, { not_yet: true }), set(3, 0, {}), { id: 4, kind: 'goal_resumed', mc_day: 7, details: { goal_id: 1 } }]);
  const t = describeGoals(g.open, g.current, () => null);
  assert.match(t, /goal 1 \(BEING[^-]*since day 3; it/); assert.match(t, /goal 2[^-]*never worked on/); assert.match(t, /goal 3[^-]*since day 5; not worked on since day 7/);
});

test('the same want in other words is one goal', () => {
  const open = [{ id: 1, goal: 'Go back to 241 69 50 and pick up what was dropped, all of it', reason: 'r' }, { id: 2, goal: 'A brush of my own', reason: 'r' }];
  assert.equal(sameGoal('Go back to 241 69 50 and pick up everything that was dropped', open)?.id, 1);
  assert.equal(sameGoal('Something else entirely', open), null);
  assert.match(describeGoals([...open, { id: 3, goal: 'Go to 241 69 50 and pick up what was dropped', reason: 'r' }], null, () => null), /goal 3[^]*nearly the same as goal 1/);
});

test('it is told how long it sat still, once that is much', () => {
  const { log, did } = life();
  did(at(1, 0, 0), 'go_to', {}, { ms: 900_000 }); did(at(1, 0, 0), 'wait', {}, { ms: 60_000 }); assert.equal(satStill(log), null);
  did(at(1, 0, 0), 'shelter', {}, { ms: 11 * 60_000 }); assert.match(satStill(log), /sat still for 12/);
  assert.equal(satStill(log, Date.now() + 3_600_000), null);
});
test('a morning is not told as an evening, and health that cannot come back is not waited for', () => {
  assert.match(hour(1500, true), /^morning, 10 of the day's 11 minutes/); assert.match(hour(12000, true), /^evening, 1 /); assert.match(hour(14000, false), /^night/); assert.match(hour(23800, true), /^night, light again in 1 minutes; until then/);
  const p = { where: {}, health: 10, food: 16, inventory: {} }; assert.match(formatPerception(p), /too little food for health/); assert.doesNotMatch(formatPerception({ ...p, food: 18 }), /too little/);
});

test('what stands round its bed is told as it saw it', () => {
  const bed = { x: 1, y: 64, z: 2, mc_day: 5 }; const chest = { block: 'chest', x: 3, y: 64, z: 2 };
  assert.equal(describeHome(null), null);
  const open = describeHome({ ...bed, closed: false, roof: false, open_sides: ['north'], outside: [{ ...chest, covered: false }] });
  assert.match(open, /no closed room, as it saw it on day 5/); assert.match(open, /no roof/); assert.match(open, /wall to the north/); assert.match(open, /chest at 3 64 2, all of them under the open sky/);
  assert.match(describeHome({ ...bed, closed: true, door: true, floor: 9, walls: { stone: 20 }, inside: [chest], outside: [] }), /closed room.*9 blocks of floor, with a door, its walls of 20 stone\. In it stand chest/);
});

test('it is told when a wait was for want of a tool, and that a bed will take it soon', () => {
  const { log, did } = life();
  for (let i = 0; i < 6; i++) did(at(1, 0, 0), 'wait', {}, { ms: 60_000, details: { no_tool: true } });
  assert.match(satStill(log), /For 6 of those it had nothing with it that breaks rock/);
  assert.match(hour(12000, true), /slept in in 30 seconds/); assert.match(hour(12700, true), /can be slept in now/); assert.doesNotMatch(hour(5000, true), /bed/);
});

test('it is told what a death would leave it with', () => {
  const o = { p: { where: { x: 0, z: 0 }, inventory: { coal: 3 } }, bed: null, places: [], lost: [], woke: null };
  assert.match(describeStakes({ ...o, chests: [], unopened: [{ block: 'chest', x: 1, y: 2, z: 3 }] }), /own nothing at all.*a chest at 1 2 3 that it has never opened/);
  const s = describeStakes({ ...o, chests: [{ mine: true, contents: { cobblestone: 9, stone_pickaxe: 1 } }, { mine: false, contents: { bread: 4 } }] });
  assert.match(s, /filled itself: 9 cobblestone, 1 stone_pickaxe; no weapon, nothing to eat among it/); assert.doesNotMatch(s, /bread/);
});
