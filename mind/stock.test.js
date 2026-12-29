import test from 'node:test';
import assert from 'node:assert/strict';
import { EventLog } from './log.js';
import { EYE } from './looking.js';
import { describeDays, describeSore } from './stock.js';

const at = { day: 5 }; const make = () => { const log = new EventLog(':memory:', { lifeId: 't', where: () => ({ mc_day: at.day }) }); return { log, add: (day, kind, details) => { at.day = day; log.append({ source: 't', kind, details }); } }; };
const saw = (x, content, what) => ({ eye: EYE, at: { x, y: 64, z: 0 }, sees: 's', wrong: what ? [{ what, where: 'left' }] : [], strikes: '', would_change: null, content });

test('knows where its last three days went, and nothing older', () => {
  const { log, add } = make(); add(2, 'action_result', { skill: 'build', ok: true, ms: 9e6 }); assert.equal(describeDays(log, 5), null);
  add(4, 'action_result', { skill: 'wait', ok: true, ms: 12 * 60_000 }); add(5, 'action_result', { skill: 'craft', ok: false, ms: 3 * 60_000 }); add(5, 'block_placed', { block: 'stone' });
  assert.match(describeDays(log, 5), /12 waiting, 3 crafting and smelting\. 3 of these 15 went into things that did not come off.* 1 blocks/);
});

test('what it saw wrong stays with it until it looks there again and is content', () => {
  const { log, add } = make(); add(1, 'looked_at', saw(0, false, 'a hole in the wall')); add(2, 'looked_at', saw(0, false, 'a hole in the wall')); add(2, 'looked_at', saw(100, true)); add(3, 'looked_at', saw(200, true));
  assert.match(describeSore(log), /around 0 64 0, on day 2: a hole in the wall\. It has not been content with it since day 1, 2 looks in a row/);
  add(4, 'looked_at', saw(0, true)); assert.equal(describeSore(log), null);
});
