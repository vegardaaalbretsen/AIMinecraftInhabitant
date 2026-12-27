import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventLog } from './log.js';
import { Memory } from './memory.js';
import { answer, gather } from './answer.js';

function setup(reply) {
  let day = 2; const log = new EventLog(':memory:', { lifeId: 't', where: () => ({ mc_day: day, mc_time: 1, x: 0, y: 0, z: 0, dimension: 'overworld' }) });
  const memory = new Memory({ log, seed: 1 });
  const id = log.append({ source: 'body', kind: 'action_result', details: { ok: true, skill: 'collect', gained: { coal: 7 } } });
  day = 9; log.append({ source: 'body', kind: 'danger', details: { creature: 'witch' } });
  const queue = { call: async (role) => { if (role === 'embedding') throw new Error('down'); return { text: JSON.stringify(reply(id)) }; } };
  return { memory, id, ask: (question) => answer({ memory, queue, character: { name: 'N', sheet: 's' }, question }) };
}

test('an answer that its events bear out is given, with them', async () => {
  const s = setup((id) => ({ remembers: true, answer: 'I dug 7 coal.', event_ids: [id] }));
  assert.deepEqual(await s.ask('How much coal did you dig on day 2?'), { remembers: true, answer: 'I dug 7 coal.', event_ids: [s.id] });
});
test('an invented number, or an answer without events, becomes not remembering', async () => {
  for (const r of [(id) => ({ remembers: true, answer: 'I dug 12 coal.', event_ids: [id] }), () => ({ remembers: true, answer: 'I dug coal.', event_ids: [] }), () => ({ remembers: true, answer: 'A dragon came.', event_ids: [4711] })]) {
    const a = await setup(r).ask('coal?'); assert.equal(a.remembers, false); assert.ok(a.withheld.problem);
  }
});
test('a question about a day looks up that day exactly', () => {
  const s = setup(() => ({})); assert.deepEqual(gather(s.memory, 'What happened on day 2?').events.map((e) => e.id), [s.id]);
});
