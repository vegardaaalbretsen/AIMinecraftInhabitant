// npm run life [life] — keeps one character connected for as long as it should live.
// The body runs as a child process. When it exits for any reason it is started again, forever,
// with growing delays. While the server is unreachable it waits quietly and logs the outage once.
// `npm run stop` (or Ctrl+C) asks it to stop cleanly.
import { fork } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync, createWriteStream, renameSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, loadConfig, lifeConfig, loadEnv } from '../config/load.js';
import { openLifeLog } from './log.js';
import { BodyLink } from './body_link.js';
import { goodAt } from './craft.js';
import { Mind } from './mind.js';
import { ModelQueue } from './queue.js';
import { IdunTransport } from './idun.js';
import { temperOf } from './impressions.js';
import { drivesOf } from './feelings.js';

const temperament = (t) => ({ ...temperOf(t), drives: drivesOf(t?.drives), bound_to: t?.bound_to ?? {} }); // bound_to: people by name, and how strongly

export const STATUS_FILE = 'status.json';
export const STOP_FILE = 'stop.request';
export const LOCK_FILE = 'life.lock';

/** Whether a process with this pid is running. */
export function alive(pid) {
  try { process.kill(Number(pid), 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

/** Resolves true if something accepts TCP connections on host:port. */
export function reachable(host, port, timeoutMs = 3000) {
  return new Promise((resolve) => {
    const s = net.createConnection({ host, port });
    const done = (ok) => { s.destroy(); resolve(ok); };
    s.setTimeout(timeoutMs, () => done(false));
    s.once('connect', () => done(true));
    s.once('error', () => done(false));
  });
}

/** What everybody knows who has lived in this world for a while, and over it what somebody knows better: its own words on a matter take the place of the common ones. */
export function withCommon(own, common) {
  const parts = (t) => String(t ?? '').replace(/\r/g, '').split(/\n\n+/).map((x) => x.trim()).filter(Boolean); const head = (x) => x.match(/^\*\*(.+?)\.?\*\*/)?.[1]; const mine = parts(own); const has = new Set(mine.map(head));
  return [...mine, ...parts(common).filter((x) => !has.has(head(x)))].join('\n\n');
}

/** Reads a character sheet. The name in prompts is the sheet's name, even when the test bot joins under another. */
export function loadCharacter(id) {
  const sheet = readFileSync(path.join(ROOT, 'characters', `${id}.md`), 'utf8');
  const name = sheet.match(/\*\*Name:\*\*\s*([^\n(]+)/)?.[1]?.trim();
  if (!name) throw new Error(`characters/${id}.md has no name`);
  // Read from the sheet once by tools/temper.js and kept beside it, so every copy of a character feels the same.
  const file = path.join(ROOT, 'characters', `${id}.temper.json`);
  // what it has learned of how things are done, for those who have: never what to do (characters/<id>.knows.md)
  const known = path.join(ROOT, 'characters', `${id}.knows.md`); const own = existsSync(known) ? readFileSync(known, 'utf8').trim() : null;
  const knows = withCommon(own, readFileSync(path.join(ROOT, 'characters', 'common.knows.md'), 'utf8'));
  return { id, name, sheet, knows, own_knows: own, temper: temperament(existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null) };
}

/** The other characters in the same world: under which name each joins, and what it is called. */
export function kinOf(config, life) {
  const world = life.world ?? life.name;
  return Object.entries(config.lives).filter(([n, l]) => n !== life.name && l.mind && (l.world ?? n) === world).map(([, l]) => ({ name: l.bot_name, who: loadCharacter(l.character) })).map(({ name, who }) => ({ name, called: who.name, ...(who.knows ? { good_at: goodAt(who) } : {}) }));
}

/** Delay before the next start: grows with failures in a row, never stops. */
export function nextDelay(delays, failuresInRow) {
  return delays[Math.min(failuresInRow, delays.length - 1)];
}

async function main() {
  const config = loadConfig();
  const life = lifeConfig(config, process.argv[2] || 'test');
  mkdirSync(life.dataDir, { recursive: true });
  const file = (f) => path.join(life.dataDir, f);

  // One supervisor per life: two bots with one name would kick each other forever.
  if (existsSync(file(LOCK_FILE))) {
    const pid = readFileSync(file(LOCK_FILE), 'utf8').trim();
    if (alive(pid)) { console.error(`Life "${life.name}" is already running (pid ${pid}).`); process.exit(1); }
  }
  writeFileSync(file(LOCK_FILE), String(process.pid));
  rmSync(file(STOP_FILE), { force: true });

  let lastWhere = null;
  const log = openLifeLog(life.dataDir, life.name, () => lastWhere);
  const bodyLog = createWriteStream(file('body.log'), { flags: 'a' });
  const status = {
    life: life.name, bot_name: life.bot_name, supervisor_pid: process.pid, started_at: new Date().toISOString(),
    state: 'starting', body_pid: null, body_started_at: null, last_heartbeat: null, where: null, health: null, food: null,
    sleeping: false, body_starts: 0, last_event: null,
  };
  const writeStatus = () => {
    status.updated_at = new Date().toISOString();
    writeFileSync(file(`${STATUS_FILE}.tmp`), JSON.stringify(status, null, 2));
    renameSync(file(`${STATUS_FILE}.tmp`), file(STATUS_FILE));
  };
  const record = (source, kind, details = {}, cause_id = null) => {
    const id = log.append({ source, kind, details, cause_id });
    status.last_event = { id, kind, at: new Date().toISOString() };
    console.log(`[life ${life.name}] ${kind} ${JSON.stringify(details)}`);
    return id;
  };

  const startedId = record('supervisor', 'life_started', { pid: process.pid, bot_name: life.bot_name, server: `${config.server.host}:${life.port}`, mind: !!life.mind });
  writeStatus();
  setInterval(writeStatus, 5000).unref();

  // The mind lives here, in the supervisor, so it outlives any one body process. It reaches the body only
  // through the BodyLink, which is attached while a body is in the game.
  const link = new BodyLink();
  let mind = null; let queue = null;
  if (life.mind) {
    loadEnv();
    const key = process.env[config.idun.key_env];
    if (!key) { console.error(`No ${config.idun.key_env} in .env: the mind cannot reach the models.`); process.exit(1); }
    queue = new ModelQueue({ config, transport: new IdunTransport({ baseUrl: config.idun.base_url, apiKey: key }), log });
    mind = new Mind({ log, queue, body: link, character: loadCharacter(life.character), botName: life.bot_name, kin: kinOf(config, life), nightSkips: Number({ ...config.server.gamerules, ...config.lives[life.world ?? life.name].gamerules }.players_sleeping_percentage), stateFile: file('mind.json') }).start();
  }

  let stopping = false;
  let child = null;
  let wake = null; // resolves the current wait early when a stop is asked for
  const sleep = (ms) => new Promise((r) => { const t = setTimeout(r, ms); wake = () => { clearTimeout(t); r(); }; });
  const requestStop = (why) => {
    if (stopping) return;
    stopping = true;
    record('supervisor', 'life_stopping', { why });
    status.state = 'stopping';
    mind?.stop();
    if (child) child.send({ type: 'command', id: 0, name: 'quit' });
    wake?.();
  };
  setInterval(() => { if (existsSync(file(STOP_FILE))) { rmSync(file(STOP_FILE), { force: true }); requestStop('stop requested'); } }, 1000).unref();
  process.on('SIGINT', () => requestStop('SIGINT'));
  process.on('SIGTERM', () => requestStop('SIGTERM'));

  const delays = config.supervisor.restart_delays_ms;
  let failuresInRow = 0;
  let outageId = null;
  let causeId = startedId;

  while (!stopping) {
    if (!(await reachable(config.server.host, life.port))) {
      if (outageId === null) outageId = record('supervisor', 'server_unreachable', { server: `${config.server.host}:${life.port}` }, causeId);
      status.state = 'waiting_for_server';
      await sleep(nextDelay(delays, failuresInRow++));
      continue;
    }

    status.state = 'connecting';
    status.body_starts++;
    const bodyStartedAt = Date.now();
    const startId = record('supervisor', 'body_started', { attempt: status.body_starts }, outageId ?? causeId);
    outageId = null;
    child = fork(path.join(ROOT, 'body', 'inhabitant', 'process.js'), [], {
      cwd: path.join(ROOT, 'body'),
      env: { ...process.env, INHABITANT_BODY: JSON.stringify({ host: config.server.host, port: life.port, name: life.bot_name, version: config.server.minecraft_version, life: life.name, hears: { names: [life.bot_name, ...(life.character ? [loadCharacter(life.character).name] : [])], kin: kinOf(config, life).map((k) => k.name) } }) },
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
      execArgv: ['--disable-warning=ExperimentalWarning'],
      windowsHide: !process.stdout.isTTY, // started by the control board: open no extra window
    });
    status.body_pid = child.pid;
    status.body_started_at = new Date(bodyStartedAt).toISOString();
    child.stdout.on('data', (d) => bodyLog.write(d));
    child.stderr.on('data', (d) => bodyLog.write(d));
    const thisChild = child;
    child.on('message', (m) => {
      // Record first, act second: the event is in the log before the mind hears of it.
      if (m?.type === 'heartbeat') {
        lastWhere = m.where; Object.assign(status, { where: m.where, health: m.health, food: m.food, sleeping: m.sleeping, last_heartbeat: new Date().toISOString() });
      } else if (m?.type === 'event') {
        if (m.where?.mc_day != null) lastWhere = m.where;
        if (m.kind === 'spawned') status.state = 'connected';
        try { log.append({ source: 'body', kind: m.kind, details: m.details, where: m.where, cause_id: startId }); status.last_event = { kind: m.kind, at: new Date().toISOString() }; }
        catch (e) { console.error('[life] could not log a body event:', e.message); }
        console.log(`[life ${life.name}] body: ${m.kind} ${JSON.stringify(m.details)}`);
      }
      link.receive(m);
      if (m?.type === 'event' && m.kind === 'spawned') link.attach((msg) => thisChild.send(msg));
    });
    const exit = await new Promise((r) => child.once('exit', (code, signal) => r({ code, signal })));
    link.detach(`the body process exited (code ${exit.code})`);
    const ranMs = Date.now() - bodyStartedAt;
    child = null;
    status.body_pid = null;
    status.state = stopping ? 'stopping' : 'restarting';
    const exitId = record('supervisor', 'body_exited', { ...exit, ran_s: Math.round(ranMs / 1000) }, startId);
    causeId = exitId;
    if (stopping) break;
    failuresInRow = ranMs >= config.supervisor.healthy_after_s * 1000 ? 0 : failuresInRow + 1;
    const delay = nextDelay(delays, failuresInRow);
    record('supervisor', 'body_restart_scheduled', { delay_ms: delay, failures_in_row: failuresInRow }, exitId);
    await sleep(delay);
  }

  await mind?.stop();
  queue?.close();
  record('supervisor', 'life_stopped', {});
  status.state = 'stopped';
  writeStatus();
  log.close();
  bodyLog.end();
  rmSync(file(LOCK_FILE), { force: true });
  process.exit(0);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
