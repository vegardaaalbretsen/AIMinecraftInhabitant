import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, rmSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { EventLog } from './log.js';
import { Memory, TASTE_STEP, mentions } from './memory.js';
import { birthSeed, metIn, pull, temperOf, thingNamed } from './impressions.js';

const THINGS = JSON.parse(readFileSync(new URL('./things.json', import.meta.url), 'utf8'));
const all = ['creature', 'block', 'item', 'landscape', 'weather'].flatMap((c) => THINGS[c].map((n) => `${c}:${n}`));
const at = (day, x = 0) => ({ mc_day: day, mc_time: 100, dimension: 'overworld', x, y: 64, z: 0 });
function born(file = ':memory:', seed = 1016) { let where = at(1); const log = new EventLog(file, { lifeId: 't', where: () => where }); return { log, memory: new Memory({ log, seed }), go: (w) => { where = w; } }; }

test('the same birth seed gives the same first impressions, another seed gives others', () => {
  const a = all.map((t) => pull(1016, t)); const b = all.map((t) => pull(1016, t)); const c = all.map((t) => pull(2207, t));
  assert.deepEqual(a, b);
  assert.ok(a.filter((v, i) => v !== c[i]).length > all.length * 0.9);
});

test('most first impressions are faint, a few are strong, and they go both ways', () => {
  const v = all.map((t) => pull(1016, t));
  const share = (f) => v.filter(f).length / v.length;
  assert.ok(share((x) => Math.abs(x) < 0.1) > 0.5); assert.ok(share((x) => Math.abs(x) > 0.5) < 0.2); assert.ok(share((x) => Math.abs(x) > 0.5) > 0.05);
  const felt = v.filter((x) => x !== 0); // the faintest round to nothing
  assert.ok(Math.abs(felt.filter((x) => x > 0).length / felt.length - 0.5) < 0.06);
});

test('temperament colours the pull without picking things', () => {
  const size = (t) => all.reduce((s, n) => s + Math.abs(pull(1016, n, t)), 0);
  assert.ok(size({ intensity: 1.4, warmth: 0 }) > size({ intensity: 0.7, warmth: 0 }));
  const liked = (w) => all.filter((n) => pull(1016, n, { intensity: 1, warmth: w }) > 0).length;
  assert.ok(liked(1) > liked(-1));
});

test('what it meets comes from what it perceives, and is saved with its event before anything uses it', () => {
  const met = metIn({ blocks: { grass_block: {}, not_a_block: {} }, far: { oak_log: {} }, entities: [{ name: 'cow' }, { name: 'item:bone' }, { name: 'SomePlayer' }], biome: 'plains', raining: true, inventory: { bread: 1 } });
  assert.deepEqual(met.sort(), ['block:grass_block', 'block:oak_log', 'creature:cow', 'item:bone', 'item:bread', 'landscape:plains', 'weather:rain']);
  const { log, memory } = born();
  assert.equal(memory.meet(met).length, 7); assert.equal(memory.meet(met).length, 0);
  const e = log.recent(1, 'first_impressions')[0];
  assert.equal(e.details.felt.length, 7);
  assert.equal(memory.taste('cow').value, pull(1016, 'creature:cow'));
  assert.equal(memory.taste('sheep'), null, 'it has never met one');
});

test('a taste changes only when events that happened support it', () => {
  const { log, memory } = born();
  memory.meet(['creature:cow', 'creature:spider']);
  const hurt = log.append({ source: 'body', kind: 'damaged', details: { amount: 3, by: 'spider' } });
  const thought = log.append({ source: 'mind', kind: 'action_chosen', details: { why: 'spider', skill: 'x' } });
  const no = (p) => { const r = memory.proposeTaste({ change: -0.2, why: 'it bit', ...p }); assert.equal(r.ok, false); return r.problem; };
  assert.match(no({ thing: 'spider', event_ids: [] }), /no events/);
  assert.match(no({ thing: 'spider', event_ids: [99999] }), /does not exist/);
  assert.match(no({ thing: 'cow', event_ids: [hurt] }), /nothing to do with/);
  assert.match(no({ thing: 'spider', event_ids: [thought] }), /not something that happened/);
  assert.match(no({ thing: 'sheep', event_ids: [hurt] }), /never met/);
  assert.equal(log.recent(10, 'taste_change_rejected').length, 5);
  const before = memory.taste('spider').value;
  const r = memory.proposeTaste({ thing: 'spider', change: -5, why: 'it bit', event_ids: [hurt] });
  assert.equal(r.ok, true); assert.ok(Math.abs(r.value - Math.max(-1, before - TASTE_STEP)) < 0.002);
  assert.match(no({ thing: 'spider', event_ids: [hurt] }), /already changed/);
});

test('names are matched whole', () => {
  assert.equal(mentions({ gained: { iron_ore: 1 } }, 'iron'), false);
  assert.equal(mentions({ message: 'Killed cave spider.' }, 'cave_spider'), true);
  assert.equal(mentions({ why: 'cow' }, 'cow'), false, 'a reason is a thought');
  assert.equal(thingNamed('creature:unicorn'), null); assert.equal(thingNamed('cow'), 'creature:cow');
});

test('facts keep where they came from, when they were confirmed, and every earlier value', () => {
  const { log, memory, go } = born();
  const e1 = log.append({ source: 'body', kind: 'container_seen', details: {} });
  const f = { about: 'place', subject: 'chest at 1 2 3', key: 'holds' };
  memory.learn({ ...f, value: { bread: 3 }, event_id: e1 });
  go(at(4)); const e2 = log.append({ source: 'body', kind: 'container_seen', details: {} });
  memory.learn({ ...f, value: { bread: 3 }, event_id: e2 });
  assert.deepEqual([memory.facts('place').length, memory.facts('place')[0].mc_day, memory.facts('place')[0].confirmed_day], [1, 1, 4]);
  memory.learn({ ...f, value: { bread: 1 }, how: 'told', event_id: e2 });
  assert.deepEqual(memory.facts('place', f.subject).map((x) => [x.value, x.how]), [[{ bread: 1 }, 'told']]);
  assert.equal(memory.history('place', f.subject, 'holds').length, 2);
  assert.throws(() => memory.learn({ ...f, value: 1, event_id: 999 }), /event that exists/);
});

test('recall ranks by time, weight, matching words and nearness', () => {
  const { log, memory, go } = born();
  const ep = (day, x, text, importance) => { go(at(day, x)); const e = log.append({ source: 'body', kind: 'action_result', details: {} }); memory.addEpisode({ text, importance, event_ids: [e] }); };
  ep(1, 500, 'A witch killed it by the river', 0.9); ep(9, 0, 'It dug some gravel', 0.1); ep(5, 100, 'It baked bread', 0.3);
  const first = (q) => memory.recall({ where: at(10, 0), ...q })[0].text;
  assert.match(first({ text: 'who was the witch by the river' }), /witch/);
  assert.match(first({}), /gravel/);
  assert.match(memory.recall({ where: at(10, 100), text: 'bread' })[0].text, /bread/);
});

test('nothing is lost by a restart, and nothing can be deleted', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'mem-')); const file = path.join(dir, 'life.db');
  const a = born(file); a.memory.meet(['creature:cow']);
  const e = a.log.append({ source: 'body', kind: 'home_set', details: { x: 1 } });
  a.memory.learn({ about: 'place', subject: 'home', key: 'at', value: [1, 2, 3], event_id: e }); a.memory.addEpisode({ text: 'x', importance: 0.5, event_ids: [e] });
  a.log.close();
  const b = born(file);
  assert.equal(b.memory.meet(['creature:cow']).length, 0); assert.deepEqual(b.memory.facts('place')[0].value, [1, 2, 3]); assert.equal(b.memory.recall({}).length, 1);
  for (const t of ['impressions', 'facts', 'episodes']) assert.throws(() => b.log.db.exec(`DELETE FROM ${t}`), /only added to/);
  assert.throws(() => b.log.db.exec('UPDATE impressions SET pull = 1'), /only added to/);
  b.log.close(); rmSync(dir, { recursive: true });
});

test('the birth seed is read from the sheet', () => { assert.equal(birthSeed('- **Birth seed:** 1016'), 1016); assert.throws(() => birthSeed('nothing')); });

test('a temperament stays within its bounds, and a missing one is neutral', () => {
  assert.deepEqual(temperOf(null), { intensity: 1, warmth: 0 });
  assert.deepEqual(temperOf({ intensity: 9, warmth: -4 }), { intensity: 1.5, warmth: -1 });
  assert.deepEqual(temperOf({ intensity: 'x', warmth: 0.3 }), { intensity: 1, warmth: 0.3 });
});

test('a thunderstorm is met as thunder, not as rain', () => {
  assert.deepEqual(metIn({ raining: true, thundering: true }), ['weather:thunder']);
});

test('lessons come back when they fit: by meaning, by the moment, and each only once', () => {
  const { memory, log } = born(); log.append({ source: 'mind', kind: 'woke', details: {} }); const add = (day, ...texts) => memory.db.prepare('INSERT INTO diary (mc_day, from_event, to_event, lines, insights) VALUES (?, 1, 1, ?, ?)').run(day, '[]', JSON.stringify(texts.map((text) => ({ text, event_ids: [1] }))));
  add(3, 'Banking works, the coal stored in a chest was never at risk.', 'Rabbits run fast.'); add(5, 'Fighting a zombie at low health ends badly.', 'Banking works, the coal stored in a chest was never at risk.');
  const t = (o) => memory.lessons({ day: 6, ...o }).map((l) => l.text);
  assert.deepEqual(t({ text: 'mine coal' }), ['Banking works, the coal stored in a chest was never at risk.']);
  assert.match(t({ text: 'mine coal', now: 'zombie low health' }).join(), /zombie at low health/); assert.deepEqual(t({ text: 'sail' }), []);
  const open = memory.lessonsWithoutVector(); assert.equal(open.length, 4); open.forEach((l) => memory.addLessonVector(l, /Rabbits/.test(l.text) ? [1, 0] : [0, 1]));
  assert.equal(memory.lessonsWithoutVector().length, 0); assert.deepEqual(t({ embedding: [1, 0], n: 1 }), ['Rabbits run fast.']);
});
