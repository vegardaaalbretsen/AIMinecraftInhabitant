import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ModelQueue, ModelsUnavailableError, HttpError } from './queue.js';
import { readStream } from './idun.js';
import { EventLog } from './log.js';

const config = (over = {}) => ({
  idun: { max_parallel: 3, reserved_for_talker: 1 },
  roles: {
    talker: { model: 'small', priority: 0, timeout_s: 30 },
    planner: { model: 'fast', priority: 1, timeout_s: 30 },
    director: { model: 'big', priority: 2, timeout_s: 30 },
  },
  queue: { retry_delays_ms: [1, 1], unavailable_after_failures: 3, probe_every_s: 0.01, ...over },
});

/** A fake model: each call waits until the test answers it. */
function fakeModel() {
  const calls = [];
  return {
    calls,
    probes: 0,
    probeOk: false,
    chat(body, { signal, onFirstToken }) {
      return new Promise((resolve, reject) => {
        const c = { body, resolve: (text) => { onFirstToken(); resolve({ text }); }, reject };
        signal.addEventListener('abort', () => reject(signal.reason));
        calls.push(c);
      });
    },
    async probe() { this.probes++; if (!this.probeOk) throw new Error('down'); return []; },
  };
}

/** Starts a call the test will not wait for; close() rejects it at the end. */
const bg = (p) => { p.catch(() => {}); return p; };
const tick = () => new Promise((r) => setImmediate(r));
const until = async (f, ms = 2000) => { const end = Date.now() + ms; while (!f() && Date.now() < end) await new Promise((r) => setTimeout(r, 2)); assert.ok(f()); };

test('at most max_parallel run, and the last slot is kept for the Talker', async () => {
  const m = fakeModel();
  const q = new ModelQueue({ config: config(), transport: m });
  for (let i = 0; i < 4; i++) bg(q.call('director', { messages: [{ role: 'user', content: `d${i}` }] }));
  await tick();
  assert.equal(m.calls.length, 2, 'only 2 of 3 slots for non-Talker calls');
  bg(q.call('talker', { messages: [] }));
  await tick();
  assert.equal(m.calls.length, 3);
  assert.equal(m.calls[2].body.model, 'small');
  assert.deepEqual(q.stats().runningByRole, { director: 2, talker: 1 });
  q.close();
});

test('waiting calls start in priority order: Talker, Planner, Director', async () => {
  const m = fakeModel();
  const q = new ModelQueue({ config: config(), transport: m });
  bg(q.call('director', { n: 'd0' })); bg(q.call('director', { n: 'd1' })); bg(q.call('talker', { n: 't0' }));
  await tick();
  assert.equal(m.calls.length, 3);
  bg(q.call('director', { n: 'd2' })); bg(q.call('planner', { n: 'p0' })); bg(q.call('talker', { n: 't1' }));
  await tick();
  assert.deepEqual(q.stats().queued, { talker: 1, planner: 1, director: 1 });
  m.calls[0].resolve('x'); await until(() => m.calls.length === 4);
  assert.equal(m.calls[3].body.n, 't1');
  // Two Talker calls now run. The third slot stays free for a Talker, so the Planner waits...
  m.calls[1].resolve('x'); await until(() => q.stats().running === 2);
  await tick();
  assert.equal(m.calls.length, 4);
  // ...until a Talker call ends, and then it goes before the Director.
  m.calls[2].resolve('x'); await until(() => m.calls.length === 5);
  assert.equal(m.calls[4].body.n, 'p0');
  q.close();
});

test('a call that times out is retried, then succeeds, and every attempt is logged in full', async () => {
  const m = fakeModel();
  const log = new EventLog(':memory:', { lifeId: 't' });
  const cfg = config();
  cfg.roles.planner.timeout_s = 0.02;
  const q = new ModelQueue({ config: cfg, transport: m, log });
  const p = q.call('planner', { messages: [{ role: 'user', content: 'what next?' }] });
  await until(() => m.calls.length === 2);
  m.calls[1].resolve('mine');
  const res = await p;
  assert.equal(res.text, 'mine');
  assert.equal(res.attempt, 2);
  const rows = log.db.prepare('SELECT * FROM model_calls ORDER BY id').all();
  assert.deepEqual(rows.map((r) => r.status), ['timeout', 'ok']);
  assert.deepEqual(JSON.parse(rows[1].request), { model: 'fast', messages: [{ role: 'user', content: 'what next?' }] });
  assert.deepEqual(JSON.parse(rows[1].response), { text: 'mine' });
  assert.equal(typeof rows[1].first_token_ms, 'number');
});

test('a 400 error is not retried', async () => {
  const m = fakeModel();
  const q = new ModelQueue({ config: config(), transport: m });
  const p = q.call('planner', {});
  await tick();
  m.calls[0].reject(new HttpError(400, 'bad request'));
  await assert.rejects(p, /HTTP 400/);
  assert.equal(m.calls.length, 1);
});

test('after repeated failures the models are unavailable, and a probe brings them back', async () => {
  const m = fakeModel();
  const log = new EventLog(':memory:', { lifeId: 't' });
  const states = [];
  const q = new ModelQueue({ config: config(), transport: m, log, onState: (s) => states.push(s) });
  const p = q.call('planner', {});
  for (let i = 0; i < 3; i++) { await until(() => m.calls.length === i + 1); m.calls[i].reject(new HttpError(503, 'down')); }
  await assert.rejects(p, ModelsUnavailableError);
  assert.equal(q.stats().state, 'unavailable');
  await assert.rejects(q.call('talker', {}), ModelsUnavailableError);
  m.probeOk = true;
  await until(() => q.stats().state === 'available');
  assert.deepEqual(states, ['unavailable', 'available']);
  assert.deepEqual(log.recent(5).map((e) => e.kind), ['models_unavailable', 'models_available']);
  q.stop();
});

test('waiting calls are failed at once when the models become unavailable', async () => {
  const m = fakeModel();
  const cfg = config({ unavailable_after_failures: 2, retry_delays_ms: [] });
  const q = new ModelQueue({ config: cfg, transport: m });
  const running = [q.call('director', {}), q.call('director', {})];
  const waiting = q.call('director', {});
  await tick();
  m.calls[0].reject(new Error('ECONNRESET')); m.calls[1].reject(new Error('ECONNRESET'));
  await Promise.allSettled(running);
  await assert.rejects(waiting, ModelsUnavailableError);
  q.stop();
});

test('the stream reader collects text and reasoning and notices the first token', async () => {
  const lines = [
    'data: {"choices":[{"delta":{"reasoning_content":"hm"}}]}\n',
    'data: {"choices":[{"delta":{"content":"Hei"}}]}\n\ndata: {"choices":[{"delta":{"content":" der"},"finish_reason":"stop"}]}\n',
    'data: {"choices":[],"usage":{"completion_tokens":3}}\n', 'data: [DONE]\n',
  ];
  let first = 0;
  const out = await readStream((async function* () { for (const l of lines) yield new TextEncoder().encode(l); })(), () => first++);
  assert.equal(out.text, 'Hei der');
  assert.equal(out.reasoning, 'hm');
  assert.equal(out.finish_reason, 'stop');
  assert.deepEqual(out.usage, { completion_tokens: 3 });
  assert.ok(first >= 1);
});
