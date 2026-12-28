// What the control board can see and do. It starts the same scripts the npm commands start, as separate
// processes that outlive the board, and stops them the same clean way as `npm run stop`.
// It never talks to a mind: it can start and stop a life, not tell it anything.
import { actionWords } from './thoughts.js';
import { spawn, execFileSync } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, renameSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { ROOT, lifeConfig } from '../../config/load.js';
import { alive, reachable, loadCharacter, LOCK_FILE, STATUS_FILE, STOP_FILE } from '../../mind/life.js';
import { rconFor } from '../../server/paper.js';
import { stopServer } from '../../server/stop.js';

const SPARE_MB = 500; // memory to leave for everything else when a server starts
const TAIL_BYTES = 64 * 1024;
const readJson = (f) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } };
const readText = (f) => { try { return readFileSync(f, 'utf8').trim(); } catch { return null; } };
const mtime = (f) => { try { return statSync(f).mtimeMs; } catch { return 0; } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** A question the human must answer before an action goes on. `add` is merged into the next request. */
export class Ask extends Error {
  constructor(message, options) { super(message); this.options = options; }
}

/** Removes colour codes, so the terminal text is plain. */
export const plain = (s) => s.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').replace(/\r/g, '');

/** Reads whole lines from byte `from` on; the last 64 KB when `from` is null or the file was replaced. */
export function tailFile(file, from = null) {
  let size; try { size = statSync(file).size; } catch { return { text: '', next: 0, reset: from === null || from > 0 }; }
  const reset = from === null || from > size;
  const start = reset || size - from > TAIL_BYTES * 4 ? Math.max(0, size - TAIL_BYTES) : from;
  const skipped = start !== from;
  if (size === start) return { text: '', next: size, reset };
  const buf = Buffer.alloc(size - start);
  const fd = openSync(file, 'r');
  let n; try { n = readSync(fd, buf, 0, buf.length, start); } finally { closeSync(fd); }
  let end = buf.lastIndexOf(10, n - 1) + 1; // a half-written line waits for the next read
  if (end === 0) { if (n < TAIL_BYTES) return { text: '', next: start, reset }; end = n; }
  const begin = skipped && start > 0 ? buf.indexOf(10) + 1 : 0; // the first line is probably cut in two
  return { text: plain(buf.toString('utf8', begin, end)), next: start + end, reset: reset || skipped };
}

/** Whether a pid is a running Java. Windows reuses pids, so the number alone proves nothing. */
function isJava(pid) {
  if (!pid || !alive(pid)) return false;
  if (process.platform !== 'win32') return true;
  try { return /java/i.test(execFileSync('tasklist', ['/FI', `PID eq ${Number(pid)}`, '/NH', '/FO', 'CSV'], { encoding: 'utf8', windowsHide: true })); } catch { return true; }
}

/** @param {any} config  @param {any} [deps] replaced in the tests */
export function createControl(config, deps = {}) {
  const d = {
    dir: path.join(ROOT, 'data', '_board'),
    resolve: (name) => lifeConfig(config, name),
    spawn, reachable, isJava, rconFor, stopServer,
    freeMb: () => os.freemem() / 1048576,
    pollMs: 1000,
    ...deps,
  };
  const names = Object.keys(config.lives);
  const servers = names.filter((n) => !config.lives[n].world);
  const people = names.filter((n) => config.lives[n].person !== false);
  const worldOf = (name) => config.lives[name].world ?? name;
  const busy = new Map(); // "server:dev" -> what is being done to it right now
  const notes = new Map(); // "server:dev" -> why the last start or stop did not work
  const probes = new Map();

  const recordFile = (kind, name) => path.join(d.dir, `${kind}-${name}.json`);
  const logFile = (kind, name) => path.join(d.dir, `${kind}-${name}.log`);
  /** The process this board (or an earlier run of it) started, if it still runs. */
  const launched = (kind, name) => { const r = readJson(recordFile(kind, name)); return r && alive(r.pid) ? r : null; };

  function check(kind, name) {
    if (!(kind === 'server' ? servers : kind === 'person' ? people : []).includes(name)) throw new Error(`Unknown ${kind} "${name}"`);
  }

  /** Is the game port open? Asked at most every 1.5 s, however many pages are open. */
  function up(name) {
    const old = probes.get(name);
    if (old && Date.now() - old.at < 1500) return old.answer;
    const answer = d.reachable(config.server.host, d.resolve(name).port, 1000);
    probes.set(name, { at: Date.now(), answer });
    return answer;
  }

  async function serverState(name) {
    const doing = busy.get(`server:${name}`);
    if (doing) return doing;
    if (await up(name)) return 'running';
    const r = launched('server', name);
    return r && Date.now() - Date.parse(r.started_at) < 10 * 60_000 ? 'starting' : 'stopped';
  }

  function personRunning(name) {
    const life = d.resolve(name);
    const pid = readText(path.join(life.dataDir, LOCK_FILE));
    if (!pid || !alive(pid)) return null;
    const status = readJson(path.join(life.dataDir, STATUS_FILE));
    const ours = launched('person', name)?.pid === Number(pid);
    // The supervisor writes its status every 5 s. An old one means a leftover lock whose pid was reused.
    if (!ours && !(status && Date.now() - Date.parse(status.updated_at) < 30_000)) return null;
    return { pid: Number(pid), ours };
  }

  function launch(kind, name, script) {
    mkdirSync(d.dir, { recursive: true });
    const log = openSync(logFile(kind, name), 'a');
    const started_at = new Date().toISOString();
    writeFileSync(log, `\n--- started from the control board, ${started_at} ---\n`);
    let child;
    try {
      child = d.spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(ROOT, script), name],
        { cwd: ROOT, detached: true, windowsHide: true, stdio: ['ignore', log, log] });
    } finally { closeSync(log); }
    const key = `${kind}:${name}`;
    notes.delete(key);
    child.once('error', (e) => notes.set(key, `Could not start: ${e.message}`));
    child.once('exit', (code) => { if (code) notes.set(key, `It ended with code ${code}. The terminal says why.`); });
    child.unref();
    if (child.pid) {
      const file = recordFile(kind, name);
      writeFileSync(`${file}.tmp`, JSON.stringify({ pid: child.pid, started_at }));
      renameSync(`${file}.tmp`, file);
    }
    probes.delete(name);
  }

  const claim = (key, what) => {
    if (busy.has(key)) throw new Error(`Already ${busy.get(key)}`);
    busy.set(key, what);
  };

  function askMemory(name, answers) {
    const mb = config.lives[name].memory_mb ?? config.server.memory_mb;
    const need = mb + SPARE_MB;
    const free = Math.round(d.freeMb());
    if (free >= need || answers.memory) return;
    throw new Ask(`Only ${(free / 1024).toFixed(1)} GB of memory is free, and a server reserves ${(mb / 1024).toFixed(1)} GB. The computer may become slow. Closing Chrome tabs or another server helps.`,
      [{ label: 'Start anyway', add: { memory: true } }]);
  }

  async function startServer(name, answers = {}) {
    check('server', name);
    probes.delete(name);
    const state = await serverState(name);
    if (state !== 'stopped') throw new Error(`The server "${name}" is ${state}`);
    if (d.isJava(readText(path.join(d.resolve(name).dir, 'server.pid')))) throw new Error(`The server "${name}" is still starting or saving. Try again in a moment.`);
    askMemory(name, answers);
    if (busy.has(`server:${name}`) || launched('server', name)) throw new Error(`The server "${name}" is already starting`);
    launch('server', name, 'server/start.js');
  }

  async function startPerson(name, answers = {}) {
    check('person', name);
    const key = `person:${name}`;
    if (personRunning(name)) throw new Error(`"${name}" is already running`);
    const world = worldOf(name);
    let state = await serverState(world);
    if (state === 'stopping') throw new Error(`The server "${world}" is stopping. Try again in a moment.`);
    if (state === 'stopped') {
      if (!answers.server) throw new Ask(`The "${world}" server is off.`, [{ label: 'Start both', add: { server: true } }]);
      await startServer(world, answers);
      state = 'starting';
    }
    claim(key, 'waiting for the server');
    if (state === 'running') { try { launch('person', name, 'mind/life.js'); } finally { busy.delete(key); } return; }
    (async () => { // the answer to the click does not wait for the server
      try {
        for (;;) {
          await sleep(d.pollMs);
          state = await serverState(world);
          if (state === 'running') { launch('person', name, 'mind/life.js'); return; }
          if (state !== 'starting') { notes.set(key, `The "${world}" server did not start, so this person was not started.`); return; }
        }
      } catch (e) { notes.set(key, e.message); } finally { busy.delete(key); }
    })();
  }

  /** The same stop as `npm run stop -- <life>`: ask the supervisor, then wait until it has saved. */
  async function endLife(name) {
    const life = d.resolve(name);
    const key = `person:${name}`;
    claim(key, 'stopping');
    notes.delete(key);
    try {
      writeFileSync(path.join(life.dataDir, STOP_FILE), new Date().toISOString());
      for (let i = 0; i < 60 && existsSync(path.join(life.dataDir, LOCK_FILE)); i++) await sleep(d.pollMs / 2);
      if (existsSync(path.join(life.dataDir, LOCK_FILE))) { notes.set(key, 'It has not stopped after 30 s. It may still be finishing.'); return false; }
      return true;
    } finally { busy.delete(key); }
  }

  async function stopPerson(name) {
    check('person', name);
    if (!personRunning(name)) throw new Error(`"${name}" is not running`);
    if (busy.has(`person:${name}`)) throw new Error(`Already ${busy.get(`person:${name}`)}`);
    void endLife(name).catch((e) => notes.set(`person:${name}`, e.message));
  }

  async function rcon(name, command) {
    const r = await d.rconFor(config.server, d.resolve(name));
    try { return plain(await r.command(command)).replace(/§./g, ''); } finally { r.close(); }
  }

  const living = (world) => people.filter((p) => worldOf(p) === world && personRunning(p));

  async function endServer(name, answers = {}) {
    check('server', name);
    probes.delete(name);
    const state = await serverState(name);
    if (state === 'starting') throw new Error('The server is still starting. Stop it when it is running, so the world is saved.');
    if (state !== 'running') throw new Error(`The server "${name}" is ${state}`);
    const here = living(name);
    let online = '';
    try { online = (await rcon(name, 'list')).split(':').slice(1).join(':').trim(); } catch { /* the lives are known anyway */ }
    const bots = new Set(names.filter((n) => worldOf(n) === name).map((n) => config.lives[n].bot_name));
    const others = online.split(',').map((s) => s.trim()).filter((s) => s && !bots.has(s));
    if ((here.length || others.length) && !answers.people) {
      const who = [...here.map(displayName), ...others].join(', ');
      const options = here.length
        ? [{ label: 'Stop them, then the server', add: { people: 'stop' } }, { label: 'Only the server', add: { people: 'leave' } }]
        : [{ label: 'Stop the server', add: { people: 'leave' } }];
      throw new Ask(`In this world now: ${who}.${here.length ? ' If you stop only the server, the characters wait and rejoin when it is back.' : ''}`, options);
    }
    const key = `server:${name}`;
    claim(key, 'stopping');
    notes.delete(key);
    (async () => {
      try {
        if (answers.people === 'stop') {
          const done = await Promise.all(living(name).map(endLife));
          if (done.includes(false)) { notes.set(key, 'Someone did not stop in time, so the server was left running.'); return; }
        }
        const ok = await d.stopServer(config, name);
        probes.delete(name);
        if (!ok || await up(name)) notes.set(key, 'The server did not answer the stop request.');
      } catch (e) { notes.set(key, e.message); } finally { busy.delete(key); }
    })();
  }

  /** What the human types in the command box. The characters can never reach this. */
  async function command(name, text) {
    check('server', name);
    const c = String(text ?? '').trim().replace(/^\//, '');
    if (!c || c.length > 1000 || /[\r\n]/.test(c)) throw new Error('Type one command');
    if (/^(minecraft:|bukkit:|spigot:)?(stop|restart|reload)\b/i.test(c)) throw new Error('Use the Stop and Start buttons, so nobody is cut off by accident.');
    if (await serverState(name) !== 'running') throw new Error('The server is not running');
    return (await rcon(name, c)) || '(done, no answer)';
  }

  function displayName(name) {
    const c = config.lives[name];
    try { if (c.character) return loadCharacter(c.character).name; } catch { /* no sheet */ }
    return c.bot_name;
  }

  async function state() {
    return {
      free_mb: Math.round(d.freeMb()), total_mb: Math.round(os.totalmem() / 1048576),
      servers: await Promise.all(servers.map(async (name) => ({
        name, port: config.lives[name].port, state: await serverState(name), note: notes.get(`server:${name}`) ?? null,
        people: living(name).map(displayName),
      }))),
      people: people.map((name) => {
        const life = d.resolve(name);
        const run = personRunning(name);
        const s = readJson(path.join(life.dataDir, STATUS_FILE));
        const m = life.mind ? readJson(path.join(life.dataDir, 'mind.json')) : null;
        const live = run && s?.supervisor_pid === run.pid;
        return {
          name, label: displayName(name), bot_name: life.bot_name, world: worldOf(name), mind: !!life.mind,
          state: busy.get(`person:${name}`) ?? (run ? (live ? s.state : 'starting') : 'stopped'),
          note: notes.get(`person:${name}`) ?? null,
          health: live ? s.health : null, food: live ? s.food : null, sleeping: live ? s.sleeping : false,
          goal: m?.goal?.goal ?? null, dream: m?.dream?.dream ?? null, doing: run && m?.action ? actionWords(m.action.skill, m.action.args) : null, safe_since: run ? m?.safe_since ?? null : null,
        };
      }),
    };
  }

  /** The event log as terminal lines, for a life that was started in a terminal of its own. */
  function eventLines(file, from) {
    if (!existsSync(file)) return { text: '', next: 0, reset: from === null };
    const db = new DatabaseSync(file, { readOnly: true });
    try {
      const rows = from === null
        ? db.prepare('SELECT id, real_time, source, kind, details FROM events ORDER BY id DESC LIMIT 300').all().reverse()
        : db.prepare('SELECT id, real_time, source, kind, details FROM events WHERE id > ? ORDER BY id LIMIT 500').all(from);
      return { text: rows.map((e) => `[${new Date(e.real_time).toLocaleTimeString('en-GB')}] ${e.source}: ${e.kind} ${e.details}\n`).join(''), next: rows.at(-1)?.id ?? from ?? 0, reset: from === null };
    } finally { db.close(); }
  }

  /** @param {string|null} source the source of the previous read; another one starts from the top */
  function terminal(kind, name, view, source, from) {
    check(kind, name);
    const life = d.resolve(name);
    const own = logFile(kind, name);
    let now; let file = own;
    if (kind === 'person' && view === 'body') { now = 'body log'; file = path.join(life.dataDir, 'body.log'); }
    else if (kind === 'server') {
      const latest = path.join(life.dir, 'logs', 'latest.log');
      const useOwn = launched('server', name) || (existsSync(own) && mtime(own) + 5000 >= mtime(latest));
      now = useOwn ? 'terminal' : 'server log'; if (!useOwn) file = latest;
    } else {
      const run = personRunning(name);
      const db = path.join(life.dataDir, 'life.db');
      const newest = Math.max(mtime(db), mtime(`${db}-wal`));
      const useOwn = run ? run.ours : existsSync(own) && mtime(own) + 5000 >= newest;
      now = useOwn ? 'terminal' : 'event log'; if (!useOwn) file = db;
    }
    const start = source === now ? from : null;
    return { source: now, ...(now === 'event log' ? eventLines(file, start) : tailFile(file, start)) };
  }

  return { state, startServer, stopServer: endServer, startPerson, stopPerson, command, terminal, people, resolve: d.resolve };
}
