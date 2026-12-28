import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventLog } from './log.js';
import { look, lookWords, lately, towards, mistaken, EYE } from './looking.js';

test('a picture is seen by who it is, and what it saw is remembered with the place', async () => {
  const file = path.join(mkdtempSync(path.join(os.tmpdir(), 'look-')), 'a.jpg'); writeFileSync(file, 'jpg'); let asked = null;
  const queue = { call: async (role, req) => { asked = { role, req }; return { text: JSON.stringify({ sees: 'Four grey walls.', wrong: [{ what: 'a gap', where: 'left, low' }], strikes: 'Plain as a box.', would_change: 'Close the gap.', content: false }) }; } };
  const l = await look(queue, { name: 'Ola', sheet: 'Ola likes order.', from: { x: 0, y: 64, z: 10 }, at: { x: 0, y: 66, z: 0 } }, file);
  assert.equal(asked.role, 'eyes'); const c = asked.req.messages[1].content; assert.match(c[0].text, /Ola likes order[\s\S]*to the north.*left side is towards the west, its right side towards the east/); assert.match(c[1].image_url.url, /^data:image\/jpeg;base64,/);
  assert.match(lookWords(l), /a gap \(left, low\).*Plain as a box.*not content/); assert.equal(towards({ x: 0, z: 0 }, { x: 5, z: 5 }), 'south-east');
  assert.deepEqual(mistaken({ sees: 'A room with a bed and a chest.', wrong: [] }, ['oak_chest', 'chest']), ['bed']); assert.match(lookWords({ ...l, mistaken: ['bed'] }), /In truth no bed is known there/);
  const log = new EventLog(':memory:', { lifeId: 't', where: () => ({ mc_day: 3, x: 0, y: 64, z: 0, dimension: 'overworld' }) }); assert.equal(lately(log), null);
  log.append({ source: 't', kind: 'looked_at', details: { eye: EYE, at: { x: 0, y: 66, z: 0 }, ...l } }); assert.match(lately(log), /around 0 66 0, on day 3 \(by eye, which can be mistaken; what it perceives block by block is surer\): It saw: Four grey walls/); log.append({ source: 't', kind: 'looked_at', details: { at: { x: 90, y: 66, z: 0 }, ...l } }); assert.match(lately(log), /around 90 66 0 on day 3 was not to be trusted/); log.close();
});
