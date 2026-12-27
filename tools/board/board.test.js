import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { appendFileSync, mkdtempSync, mkdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { allowed } from './board.js';
import { Ask, createControl, tailFile } from './control.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function setup(t, over = {}) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'board-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const config = { server: { host: '127.0.0.1', memory_mb: 2048 }, lives: {
    w: { port: 1, bot_name: 'One' }, guest: { world: 'w', bot_name: 'Two' }, lab: { port: 2, bot_name: 'Tester', person: false } } };
  const env = { open: new Set(), started: [], stopped: [], free: 9000, list: 'There are 0 of a max of 20 players online: ' };
  const resolve = (name) => {
    const c = config.lives[name];
    const life = { name, ...c, port: config.lives[c.world ?? name].port, dir: path.join(root, 'worlds', c.world ?? name), dataDir: path.join(root, 'data', name) };
    mkdirSync(life.dir, { recursive: true }); mkdirSync(life.dataDir, { recursive: true });
    return life;
  };
  const control = createControl(config, {
    dir: path.join(root, 'board'), resolve, pollMs: 10, isJava: () => false, freeMb: () => env.free,
    reachable: async (_h, port) => env.open.has(port),
    spawn: (_exe, args, options) => { env.started.push({ script: path.basename(args[1]), name: args[2], options }); return Object.assign(new EventEmitter(), { pid: process.pid, unref() {} }); },
    rconFor: async () => ({ command: async (c) => { env.sent = c; return env.list; }, close() {} }),
    stopServer: async (_c, name) => { env.stopped.push(name); env.open.delete(config.lives[name].port); return true; },
    ...over,
  });
  /** Pretends a life runs: its supervisor removes the lock when asked to stop. */
  const live = (name) => {
    const { dataDir } = resolve(name);
    writeFileSync(path.join(dataDir, 'life.lock'), String(process.pid));
    writeFileSync(path.join(dataDir, 'status.json'), JSON.stringify({ supervisor_pid: process.pid, state: 'connected', updated_at: new Date().toISOString() }));
    const timer = setInterval(() => { if (existsSync(path.join(dataDir, 'stop.request'))) { rmSync(path.join(dataDir, 'life.lock'), { force: true }); clearInterval(timer); } }, 5);
    t.after(() => clearInterval(timer));
  };
  return { control, env, live, resolve, root };
}

test('only the board\'s own page may change something', () => {
  const req = (method, headers) => ({ method, headers: { host: '127.0.0.1:8080', 'content-type': 'application/json', ...headers } });
  assert.ok(allowed(req('GET', {}), 8080));
  assert.ok(allowed(req('POST', { origin: 'http://127.0.0.1:8080' }), 8080));
  assert.ok(!allowed(req('POST', {}), 8080));
  assert.ok(!allowed(req('POST', { origin: 'https://evil.example' }), 8080));
  assert.ok(!allowed(req('POST', { origin: 'http://127.0.0.1:8080', 'content-type': 'text/plain' }), 8080));
  assert.ok(!allowed(req('GET', { host: 'evil.example:8080' }), 8080));
});

test('the terminal reads only new whole lines and notices a replaced file', (t) => {
  const { root } = setup(t);
  const f = path.join(root, 'x.log');
  writeFileSync(f, 'en\n\x1b[32mto\x1b[0m\nhal');
  const a = tailFile(f);
  assert.equal(a.text, 'en\nto\n');
  appendFileSync(f, 'vør\n');
  const b = tailFile(f, a.next);
  assert.deepEqual([b.text, b.reset], ['halvør\n', false]);
  assert.equal(tailFile(f, b.next).text, '');
  writeFileSync(f, 'new\n');
  assert.deepEqual([tailFile(f, b.next).text, tailFile(f, b.next).reset], ['new\n', true]);
});

test('a server starts detached, once, and little memory is a question', async (t) => {
  const { control, env } = setup(t);
  env.free = 1000;
  await assert.rejects(control.startServer('w'), Ask);
  assert.equal(env.started.length, 0);
  await control.startServer('w', { memory: true });
  assert.deepEqual([env.started[0].script, env.started[0].name, env.started[0].options.detached], ['start.js', 'w', true]);
  await assert.rejects(control.startServer('w', { memory: true }), /starting/);
  await assert.rejects(control.startServer('guest'), /Unknown server/);
  await assert.rejects(control.startPerson('lab'), /Unknown person/);
});

test('a person waits for the server that is started with them', async (t) => {
  const { control, env } = setup(t);
  await assert.rejects(control.startPerson('guest'), (e) => e instanceof Ask && e.options[0].add.server === true);
  await control.startPerson('guest', { server: true });
  await wait(40);
  assert.deepEqual(env.started.map((s) => s.script), ['start.js']);
  env.open.add(1);
  for (let i = 0; i < 100 && env.started.length < 2; i++) await wait(50);
  assert.deepEqual([env.started[1].script, env.started[1].name], ['life.js', 'guest']);
});

test('stopping a server with people in it asks first, then stops the people before the server', async (t) => {
  const { control, env, live, resolve } = setup(t);
  env.open.add(1); live('guest');
  await assert.rejects(control.stopServer('w'), (e) => e instanceof Ask && /Two/.test(e.message));
  assert.deepEqual(env.stopped, []);
  await control.stopServer('w', { people: 'stop' });
  for (let i = 0; i < 100 && !env.stopped.length; i++) await wait(10);
  assert.deepEqual(env.stopped, ['w']);
  assert.ok(!existsSync(path.join(resolve('guest').dataDir, 'life.lock')));
});

test('a human visitor is also a reason to ask', async (t) => {
  const { control, env } = setup(t);
  env.open.add(1); env.list = 'There are 1 of a max of 20 players online: Visitor';
  await assert.rejects(control.stopServer('w'), (e) => e instanceof Ask && /Visitor/.test(e.message));
});

test('a leftover lock with an old status is not a running person', async (t) => {
  const { control, resolve } = setup(t);
  const { dataDir } = resolve('guest');
  writeFileSync(path.join(dataDir, 'life.lock'), String(process.pid));
  writeFileSync(path.join(dataDir, 'status.json'), JSON.stringify({ supervisor_pid: process.pid, state: 'connected', updated_at: '2020-01-01T00:00:00Z' }));
  assert.equal((await control.state()).people.find((p) => p.name === 'guest').state, 'stopped');
});

test('the command box sends commands but does not stop the server', async (t) => {
  const { control, env } = setup(t);
  env.open.add(1);
  await control.command('w', '/list');
  assert.equal(env.sent, 'list');
  await assert.rejects(control.command('w', '/stop'), /buttons/);
  await assert.rejects(control.command('w', 'minecraft:stop'), /buttons/);
  await assert.rejects(control.command('w', 'say a\nstop'), /one command/);
});
