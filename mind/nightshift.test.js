import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventLog } from './log.js';
import { Memory } from './memory.js';
import { catchUp, metBefore } from './remember.js';
import { NightShift, checkLine, idsOf, withoutIds } from './nightshift.js';

function life() {
  let where = { mc_day: 1, mc_time: 500, dimension: 'overworld', x: 10, y: 64, z: 20 };
  const log = new EventLog(':memory:', { lifeId: 't', where: () => where });
  const memory = new Memory({ log, seed: 1016 }); const asked = []; let answer = null;
  const queue = { call: async (role, req) => { asked.push({ role, req }); if (role === 'embedding') return { vectors: req.input.map((_, i) => [1, i]) }; return { text: JSON.stringify(typeof answer === 'function' ? answer(req) : answer) }; } };
  const night = new NightShift({ memory, queue, character: { name: 'Nn', sheet: 'x' } });
  const body = (kind, details) => log.append({ source: 'body', kind, details });
  return { log, memory, night, asked, body, go: (w) => { where = { ...where, ...w }; }, says: (a) => { answer = a; } };
}
const empty = { diary: [], episodes: [], insights: [], taste_changes: [], self: [] };

test('a line holds only on events it was shown, with their numbers and creatures', () => {
  const e = { id: 7, kind: 'damaged', mc_day: 3, mc_time: 40, x: 1, y: 2, z: 3, details: { amount: 5, by: 'spider' } };
  const shown = new Map([[7, e]]);
  assert.equal(checkLine({ text: 'A spider took 5 from me on day 3.', event_ids: [7] }, shown), null);
  assert.match(checkLine({ text: 'It hurt.', event_ids: [] }, shown), /no events/);
  assert.match(checkLine({ text: 'It hurt.', event_ids: [8] }, shown), /not among/);
  assert.match(checkLine({ text: 'A spider took 6.', event_ids: [7] }, shown), /number 6/);
  assert.match(checkLine({ text: 'At -1 2 3.', event_ids: [7] }, shown), /number -1/, 'the wrong side of zero is another place');
  assert.match(checkLine({ text: 'A creeper did it.', event_ids: [7] }, shown), /no creeper/);
});

test('from dusk it writes the day; what does not hold is left out and logged', async () => {
  const l = life(); l.memory.meet(['creature:spider']);
  const bit = l.body('damaged', { amount: 5, by: 'spider', health: 15 });
  l.says({ diary: [{ text: 'A spider. 5 gone.', event_ids: [bit] }, { text: 'I built a castle.', event_ids: [] }], episodes: [{ text: 'A spider hurt it.', importance: 0.6, event_ids: [bit] }],
    insights: [{ text: 'Spiders bite.', event_ids: [bit] }, { text: 'Zombies burn.', event_ids: [bit] }], taste_changes: [{ thing: 'spider', change: -0.2, why: 'it bit', event_ids: [bit] }, { thing: 'cow', change: 0.2, why: 'x', event_ids: [bit] }], self: [] });
  assert.equal(l.night.tick({ mc_day: 1, mc_time: 11999 }), null, 'not before dusk');
  await l.night.tick({ mc_day: 1, mc_time: 12000 });
  const d = l.log.db.prepare('SELECT * FROM diary').all();
  assert.equal(d.length, 1); assert.equal(JSON.parse(d[0].lines).length, 1); assert.equal(JSON.parse(d[0].insights).length, 1);
  assert.equal(l.log.recent(9, 'diary_line_rejected').length, 2); assert.equal(l.log.recent(9, 'taste_change_rejected').length, 1); assert.equal(l.log.recent(9, 'taste_changed').length, 1);
  assert.equal(l.memory.recall({ text: 'spider' })[0].event_ids[0], bit);
  assert.match(l.log.db.prepare('SELECT text FROM self_pages').get().text, /spider/);
  assert.equal(l.night.tick({ mc_day: 1, mc_time: 13000 }), null, 'once a day');
});

test('what happens after dusk goes into the next entry, and days it missed are caught up oldest first', async () => {
  const l = life(); l.says((req) => ({ ...empty, diary: [{ text: 'A day.', event_ids: [Number(req.messages[1].content.match(/#(\d+) day/)[1])] }] }));
  l.body('woke', {}); await l.night.tick({ mc_day: 1, mc_time: 12500 });
  l.go({ mc_time: 18000 }); const late = l.body('danger', { creature: 'zombie' });
  l.go({ mc_day: 2 }); l.body('woke', {}); l.go({ mc_day: 3 }); l.body('woke', {});
  assert.equal(l.night.nextDay(4, 0), 2);
  await l.night.tick({ mc_day: 4, mc_time: 0 });
  assert.match(l.asked.at(-1).req.messages[1].content, new RegExp(`#${late} day 1`));
  assert.equal(l.night.nextDay(4, 0), 3);
});

test('seven days become one chapter that points at its days', async () => {
  const l = life();
  l.says((req) => (/Merge/.test(req.messages[0].content) ? { lines: [{ text: 'A week.', days: [1, 7] }, { text: 'Not mine.', days: [99] }] } : { ...empty, diary: [{ text: 'A day.', event_ids: [Number(req.messages[1].content.match(/#(\d+) day/)[1])] }] }));
  for (let d = 1; d <= 7; d++) { l.go({ mc_day: d }); l.body('woke', {}); await l.night.tick({ mc_day: d, mc_time: 12000 }); }
  const c = l.log.db.prepare('SELECT * FROM chapters').all();
  assert.equal(c.length, 1); assert.deepEqual([c[0].from_day, c[0].to_day, JSON.parse(c[0].lines).length], [1, 7, 1]);
});

test('when the models fail nothing is lost and it tries again later', async () => {
  const l = life(); l.body('woke', {}); l.night.queue = { call: async () => { throw new Error('down'); } };
  await l.night.tick({ mc_day: 1, mc_time: 12000 });
  assert.equal(l.night.tick({ mc_day: 1, mc_time: 12100 }), null); assert.equal(l.night.nextDay(1, 12200), 1);
});

test('exact facts are read from events once, also those from before', () => {
  const l = life();
  l.body('container_seen', { block: 'chest', x: 1, y: 2, z: 3, when: 'closed', contents: { bread: 4 } }); l.body('death', { message: 'Nn fell' }); l.body('received', { from: 'Ann', item: 'bread', count: 2 });
  l.body('action_result', { ok: false, skill: 'place', reason: 'needs_missing', args: { block: 'furnace', x: 1, y: 1, z: 1 } });
  assert.ok(catchUp(l.memory) >= 4); assert.equal(catchUp(l.memory), 0);
  assert.deepEqual(l.memory.facts('place', 'chest at 1 2 3')[0].value, { bread: 4 });
  assert.equal(l.memory.facts('person', 'Ann').length, 1);
  assert.equal(l.memory.facts('place').some((f) => /furnace/.test(f.subject)), false, 'what failed is no place');
});

test('a record without a day, long after, does not carry the first entry past the days between', async () => {
  const l = life(); l.says((req) => ({ ...empty, diary: [{ text: 'A day.', event_ids: [Number(req.messages[1].content.match(/#(\d+) day/)[1])] }] }));
  l.body('woke', {}); l.go({ mc_day: 2 }); l.body('woke', {}); l.go({ mc_day: null, mc_time: null }); l.body('test_note', {});
  await l.night.tick({ mc_day: 3, mc_time: 0 });
  assert.equal(l.night.nextDay(3, 0), 2);
});

test('ids repeated in the text are taken out, and an honest sum holds', () => {
  assert.equal(withoutIds('Punched 8 logs. [53, 55]', [53, 55]), 'Punched 8 logs.'); assert.equal(withoutIds('At (1, 2, 3)', [53]), 'At (1, 2, 3)', 'a place stays'); assert.equal(withoutIds('Found spruce. (#53)'), 'Found spruce.'); assert.equal(withoutIds('Settled it there. #266, #267'), 'Settled it there.'); assert.equal(withoutIds('Two tables (#55, #58 and #60) [#61].'), 'Two tables.');
  const shown = new Map([7, 6].map((n, i) => [i, { id: i, kind: 'action_result', mc_day: 3, details: { gained: { raw_copper: n } } }]));
  assert.equal(checkLine({ text: '13 raw copper.', event_ids: [0, 1] }, shown), null);
  assert.match(checkLine({ text: '13 raw copper.', event_ids: [0] }, shown), /number 13/);
  assert.match(checkLine({ text: '14 raw copper.', event_ids: [0, 1] }, shown), /number 14/);
});

test('what was asked for is no evidence, what came of it is', () => {
  const shown = new Map([[1, { id: 1, kind: 'action_result', mc_day: 5, details: { ok: true, skill: 'craft', args: { item: 'spruce_planks', count: 9 }, gained: { spruce_planks: 36 } } }]]);
  assert.equal(checkLine({ text: 'I made 36 planks.', event_ids: [1] }, shown), null);
  assert.match(checkLine({ text: 'I made 9 planks.', event_ids: [1] }, shown), /number 9/);
});

test('a clock set back to day 0 neither stops the diary nor shows in it', async () => {
  const { memory, night, asked, body, go, says } = life();
  says((req) => { const id = Number(req.messages[1].content.split('# The log')[1].match(/#(\d+)/)[1]); return { ...empty, diary: [{ text: 'A day.', event_ids: [id] }], episodes: [{ text: 'It ate.', importance: 0.5, event_ids: [id] }] }; });
  body('home_set', { x: 1, y: 2, z: 3 });
  go({ mc_day: 2, mc_time: 900 }); body('home_set', { x: 1, y: 2, z: 3 });
  go({ mc_day: 0, mc_time: 1000 }); const back = body('death', { message: 'fell' });
  go({ mc_day: 3, mc_time: 500 });
  assert.equal(night.nextDay(3, 500), 1);
  await night.writeDay(1); assert.equal(night.nextDay(3, 500), 2);
  await night.writeDay(2); assert.equal(night.nextDay(3, 500), null);
  const seen = asked.filter((a) => a.role === 'night_shift').at(-1).req.messages[1].content;
  assert.match(seen, new RegExp(`#${back} day 2 time 1000`)); assert.doesNotMatch(seen, /day 0/);
  catchUp(memory); assert.match(memory.facts('place').find((f) => f.key === 'death').subject, /day 2/);
});

test('a life older than its memory has met what it held and what hurt it, not what it only asked for', () => {
  const { log, body } = life();
  body('action_result', { ok: true, skill: 'collect', args: { block: 'diamond_ore' }, gained: { dirt: 2 } });
  body('damaged', { by: 'spider', amount: 2 }); body('damaged', { by: null, amount: 1 });
  assert.deepEqual(metBefore(log).sort(), ['block:dirt', 'creature:spider']);
});

test('events named in the text count when their own field is empty, and are checked all the same', async () => {
  const { memory, night, asked, body, go, says } = life(); const id = body('home_set', { x: 1, y: 2, z: 3 });
  assert.deepEqual(idsOf({ text: 'I dug. [#4 #5]', event_ids: [] }), [4, 5]);
  says({ ...empty, diary: [{ text: `Home. [#${id}]`, event_ids: [] }, { text: 'Not so. [#999]', event_ids: [] }], self: [{ text: 'I live here.', event_ids: [id] }] });
  go({ mc_day: 2 }); const next = body('home_set', { x: 1, y: 2, z: 3 }); await night.writeDay(1);
  assert.deepEqual(JSON.parse(memory.db.prepare('SELECT lines FROM diary').get().lines), [{ text: 'Home.', event_ids: [id] }]);
  says({ ...empty, diary: [{ text: 'Again.', event_ids: [next] }] }); await night.writeDay(2); assert.doesNotMatch(asked.at(-1).req.messages[1].content.split('# Its last diary')[0], /\[#/);
});
