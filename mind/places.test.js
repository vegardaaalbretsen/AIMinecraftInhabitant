import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventLog } from './log.js';
import { ownPlaces } from './own.js';
import { diggings, othersPlaces, isOwn, putItself, describeKnown, namesToKeep, namedPlaces } from './places.js';

const make = () => { let where = { mc_day: 0, x: 0, y: 64, z: 0, dimension: 'overworld' }; const log = new EventLog(':memory:', { lifeId: 't', where: () => where }); return { log, at: (w) => { where = { ...where, ...w }; }, add: (kind, details) => log.append({ source: 't', kind, details }) }; };
const hole = (x, z, blocks = 50) => ({ from: { x: x[0], y: 64, z: z[0] }, to: { x: x[1], y: 50, z: z[1] }, x, y: [50, 64], z, blocks });

test('holes that touch are one hole, with its size, its way in and how much was dug', () => {
  const { log, at, add } = make(); add('dug_out', hole([0, 10], [0, 2])); add('dug_out', hole([200, 205], [0, 2], 20)); at({ mc_day: 3 }); add('dug_out', hole([12, 30], [0, 2]));
  const d = diggings(log); assert.equal(d.length, 2); assert.deepEqual([d[0].x, d[0].blocks, d[0].from.x, d[0].first, d[0].last], [[0, 30], 100, 0, 0, 3]);
  assert.match(describeKnown(log, { x: 30, y: 50, z: 2 })[0], /x 0 to 30, y 50 to 64, z 0 to 2: 31 by 3 and 15 from bottom to top.*about 100 blocks.*begun at 0 64 0/); log.close();
});
test('a hole from before is read from the words of the old action, and not counted twice', () => {
  const { log, add } = make(); const message = [1, 2, 3, 4, 5].map((x) => `Broke stone at x:${x}.0, y:50.0, z:0.0.`).join('\n');
  add('action_result', { ok: true, skill: 'quarry', message, gained: { cobblestone: 40 } }); add('dug_out', hole([100, 110], [0, 2])); add('action_result', { ok: true, skill: 'quarry', message });
  const d = diggings(log); assert.deepEqual(d.map((h) => h.blocks), [50, 40]); assert.deepEqual(d[1].x, [1, 5]); log.close();
});
test('places of others are kept with who was there and how the bed stands, its own are not theirs', () => {
  const { log, add } = make(); add('block_placed', { block: 'chest', x: 5, y: 64, z: 5 }); assert.ok(isOwn(log, { x: 5, y: 64, z: 6 })); assert.ok(!isOwn(log, { x: 50, y: 64, z: 5 }));
  add('others_place_seen', { block: 'red_bed', x: 50, y: 64, z: 5, with: ['Ola'], room: { closed: true, floor: 9 } }); add('others_place_seen', { block: 'chest', x: 52, y: 64, z: 5, with: [] }); add('person_met', { name: 'Ola', x: 51, y: 64, z: 5 });
  assert.equal(othersPlaces(log).length, 1); const w = describeKnown(log, { x: 0, y: 64, z: 5 }, (n) => n, [{ name: 'Ola', called: 'Ola' }]);
  assert.match(w[0], /saw Ola, around 50 64 5, 50 blocks from here: 1 red_bed, 1 chest; the bed stands in a closed room with 9 blocks/); assert.match(w[1], /Ola: last seen on day 0 at 51 64 5/); log.close();
});

test('a table it put down to work at and left there is its own, whoever stands beside it; one it took along again is nowhere', () => {
  const { log, add } = make(); add('action_result', { ok: true, skill: 'craft', message: 'Placed crafting_table at (5, 64, 5).\nCollected 0 crafting_table.' }); add('action_result', { ok: true, skill: 'craft', message: 'Placed furnace at (90, 64, 5).\nCollected 1 furnace.' });
  add('others_place_seen', { block: 'crafting_table', x: 5, y: 64, z: 5, with: ['Ola'] }); assert.ok(isOwn(log, { x: 5, y: 64, z: 5 })); assert.deepEqual(othersPlaces(log), []); assert.deepEqual(ownPlaces(log).map((p) => p.things), [{ crafting_table: 1 }]); log.close();
});
test('a bed beside its own floor is not its own bed, unless it set it there', () => {
  const { log, add } = make(); add('block_placed', { x: 5, y: 67, z: 5, block: 'birch_planks' }); add('action_result', { skill: 'place', ok: true, args: { block: 'chest', x: 9, y: 66, z: 5 } }); add('action_result', { skill: 'place', ok: false, args: { block: 'white_bed', x: 5, y: 66, z: 5 } });
  assert.equal(putItself(log, { block: 'white_bed', x: 5, y: 66, z: 5 }), false); assert.equal(putItself(log, { block: 'chest', x: 9, y: 66, z: 5 }), true); log.close();
});

test('a place it goes back to carries its own name for it, and only what is there can be named', () => {
  const { log, add } = make(); add('dug_out', { ...hole([0, 10], [0, 2]), under: 48 }); add('dug_out', { ...hole([90, 99], [0, 2]), y: [64, 66], from: { x: 90, y: 64, z: 0 }, to: { x: 99, y: 64, z: 2 }, under: 0 });
  const kept = namesToKeep(log, [{ name: 'Long Dark', use: 'stone', x: 1, y: 63, z: 1 }, { name: 'Moon', use: 'none', x: 500, y: 64, z: 0 }]); assert.deepEqual(kept.map((k) => k.name), ['Long Dark']);
  add('place_named', kept[0]); assert.deepEqual(namesToKeep(log, [{ name: 'Long Dark', use: 'stone', x: 1, y: 63, z: 1 }]), [], 'the same again is nothing new');
  const w = describeKnown(log, { x: 0, y: 64, z: 0 }).join('\n'); assert.match(w, /what it calls "Long Dark" \(stone\), a hole it dug itself, x 0 to 10/); assert.match(w, /ground it dug away in the open, x 90/); assert.match(w, /dig_way goes on from any end/);
  add('place_named', { name: 'Old Stair', use: '', x: 2, y: 63, z: 1 }); assert.deepEqual(namedPlaces(log).map((p) => p.name), ['Old Stair']); log.close();
});
