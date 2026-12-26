import { test } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { nextDelay, reachable, alive } from './life.js';

test('restart delays grow and then stay at the longest, never giving up', () => {
  const d = [2000, 5000, 15000];
  assert.deepEqual([0, 1, 2, 3, 50, 10000].map((n) => nextDelay(d, n)), [2000, 5000, 15000, 15000, 15000, 15000]);
});

test('reachable tells an open port from a closed one', async () => {
  const srv = net.createServer().listen(0, '127.0.0.1');
  await new Promise((r) => srv.once('listening', r));
  const { port } = srv.address();
  assert.equal(await reachable('127.0.0.1', port), true);
  srv.close();
  await new Promise((r) => srv.once('close', r));
  assert.equal(await reachable('127.0.0.1', port, 500), false);
});

test('alive knows this process and not a made-up one', () => {
  assert.equal(alive(process.pid), true);
  assert.equal(alive(999999), false);
});
