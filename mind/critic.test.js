import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { critique, criticMessages } from './critic.js';

test('the critic sends the picture and the description, and never asks about taste', async () => {
  const file = path.join(mkdtempSync(path.join(tmpdir(), 'crit-')), 'p.jpg');
  writeFileSync(file, Buffer.from([0xff, 0xd8, 0xff]));
  let sent;
  const queue = { call: async (role, req) => { sent = { role, req }; return { text: JSON.stringify({ looks_like: 'a hut', problems: [{ what: 'a dirt block on the roof', where: 'roof' }], acceptable: false }) }; } };
  const r = await critique(queue, { design: { kind: 'building', purpose: 'p' }, file });
  assert.equal(sent.role, 'build_critic');
  assert.equal(r.problems.length, 1);
  assert.equal(r.acceptable, false);
  const m = criticMessages({ purpose: 'p' }, Buffer.from('x'));
  assert.match(m[1].content[1].image_url.url, /^data:image\/jpeg;base64,/);
  assert.match(m[0].content, /Do not judge taste/);
});
