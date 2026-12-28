// Paper server setup: download, settings, start, stop and read-back.
// Only the human's tools use this. The character never reaches RCON.
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync, createWriteStream, renameSync } from 'node:fs';
import { spawn, execFileSync } from 'node:child_process';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import YAML from 'yaml';
import { ROOT } from '../config/load.js';
import { Rcon } from './rcon.js';

export const RUNTIME = path.join(ROOT, 'server', 'runtime');

/** @param {any} server config.server */
export function jarPath(server) {
  return path.join(RUNTIME, `paper-${server.minecraft_version}-${server.paper_build}.jar`);
}

export function sha256File(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

/** Downloads the pinned Paper build once and refuses a file with the wrong checksum. */
export async function ensureJar(server) {
  const jar = jarPath(server);
  if (existsSync(jar)) {
    if (sha256File(jar) !== server.paper_sha256) throw new Error(`${jar} has the wrong checksum. Delete it and run again.`);
    return jar;
  }
  mkdirSync(RUNTIME, { recursive: true });
  console.log(`Downloading Paper ${server.minecraft_version} build ${server.paper_build}...`);
  const res = await fetch(server.paper_url, { headers: { 'User-Agent': 'ai-minecraft-inhabitant/0.1' } });
  if (!res.ok) throw new Error(`Paper download failed: HTTP ${res.status}`);
  const tmp = `${jar}.part`;
  await pipeline(Readable.fromWeb(res.body), createWriteStream(tmp));
  const got = sha256File(tmp);
  if (got !== server.paper_sha256) throw new Error(`Paper download has checksum ${got}, expected ${server.paper_sha256}`);
  renameSync(tmp, jar);
  return jar;
}

// ---- server.properties ---------------------------------------------------

/** @returns {Map<string,string>} */
export function parseProperties(text) {
  const m = new Map();
  for (const line of text.split(/\r?\n/)) {
    if (!line || line.startsWith('#')) continue;
    const i = line.indexOf('=');
    if (i > 0) m.set(line.slice(0, i), line.slice(i + 1));
  }
  return m;
}

/** Merges values into the file text, keeping order and comments. */
export function mergeProperties(text, values) {
  const lines = text ? text.split(/\r?\n/).filter((l, i, a) => !(i === a.length - 1 && l === '')) : [];
  const seen = new Set();
  const out = lines.map((line) => {
    const i = line.indexOf('=');
    if (line.startsWith('#') || i <= 0) return line;
    const k = line.slice(0, i);
    if (k in values) { seen.add(k); return `${k}=${values[k]}`; }
    return line;
  });
  for (const [k, v] of Object.entries(values)) if (!seen.has(k)) out.push(`${k}=${v}`);
  return out.join('\n') + '\n';
}

/** The properties this life must have, from the configuration. */
export function wantedProperties(server, life, existing) {
  return {
    ...server.properties,
    'server-port': String(life.port),
    'rcon.port': String(life.rcon_port),
    'rcon.password': existing.get('rcon.password') || randomBytes(24).toString('hex'),
    'level-name': 'world',
  };
}

export function writeProperties(server, life) {
  const file = path.join(life.dir, 'server.properties');
  const text = existsSync(file) ? readFileSync(file, 'utf8') : '';
  const values = wantedProperties(server, life, parseProperties(text));
  writeFileSync(file, mergeProperties(text, values));
  return values;
}

export function readProperties(life) {
  return parseProperties(readFileSync(path.join(life.dir, 'server.properties'), 'utf8'));
}

// ---- EULA: only the human accepts it --------------------------------------

export function eulaAccepted(life) {
  const file = path.join(life.dir, 'eula.txt');
  if (!existsSync(file)) {
    writeFileSync(file, '# Read https://aka.ms/MinecraftEULA and change false to true if you accept it.\neula=false\n');
    return false;
  }
  return /^eula=true\s*$/m.test(readFileSync(file, 'utf8'));
}

// ---- Paper's anti-xray -----------------------------------------------------

export function paperWorldDefaults(life) {
  return path.join(life.dir, 'config', 'paper-world-defaults.yml');
}

/** Sets the anti-xray values. Returns true if the file changed. Paper must have created it. */
export function applyAntiXray(server, life) {
  const file = paperWorldDefaults(life);
  const text = readFileSync(file, 'utf8');
  const doc = YAML.parseDocument(text);
  // Compare values, not text: Paper re-saves the file in its own format on every start.
  const current = doc.toJS()?.anticheat?.['anti-xray'] ?? {};
  if (Object.entries(server.anti_xray).every(([k, v]) => current[k] === v)) return false;
  for (const [k, v] of Object.entries(server.anti_xray)) doc.setIn(['anticheat', 'anti-xray', k], v);
  const next = doc.toString();
  if (next === text) return false;
  writeFileSync(file, next);
  return true;
}

export function readAntiXray(life) {
  return YAML.parse(readFileSync(paperWorldDefaults(life), 'utf8'))?.anticheat?.['anti-xray'];
}

// ---- Running ---------------------------------------------------------------

export async function rconFor(server, life) {
  const p = readProperties(life);
  return new Rcon({ host: server.host, port: Number(p.get('rcon.port')), password: p.get('rcon.password') }).connect();
}

/** Starts Java and resolves once the server says Done. Output goes to the console. */
export function launch(server, life, jar, { onLine } = {}) {
  const mb = life.memory_mb ?? server.memory_mb;
  const args = [`-Xms${mb}M`, `-Xmx${mb}M`, '-jar', jar, '--nogui'];
  const child = spawn(server.java, args, { cwd: life.dir, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: !process.stdout.isTTY });
  writeFileSync(path.join(life.dir, 'server.pid'), String(child.pid));
  const ready = new Promise((resolve, reject) => {
    let buf = '';
    const handle = (d) => {
      process.stdout.write(d);
      buf += d.toString();
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1);
        onLine?.(line);
        if (/\]: Done \(/.test(line)) resolve(child);
      }
    };
    child.stdout.on('data', handle);
    child.stderr.on('data', handle);
    child.once('exit', (code) => reject(new Error(`Server exited with code ${code} before it was ready`)));
  });
  return { child, ready };
}

/** The game rules of a world: those of every server, with the life's own on top. */
export const rulesOf = (server, life) => ({ ...server.gamerules, ...life?.gamerules });

/** Game rules, difficulty and border. Safe to apply on every start. */
export async function applyWorldRules(server, rcon, life) {
  for (const [rule, value] of Object.entries(rulesOf(server, life))) {
    const r = await rcon.command(`gamerule ${rule} ${value}`);
    if (!/set|now|already/i.test(r)) throw new Error(`gamerule ${rule}: ${r}`);
  }
  await rcon.command(`difficulty ${server.properties.difficulty}`);
  await rcon.command(`worldborder set ${server.world_border}`);
}

/** Addresses on which a process listens, from netstat. */
export function listeningAddresses(pid) {
  const out = execFileSync('netstat', ['-ano', '-p', 'TCP'], { encoding: 'utf8' });
  return out.split(/\r?\n/)
    .map((l) => l.trim().split(/\s+/))
    .filter((c) => c[0] === 'TCP' && c[3] === 'LISTENING' && c[4] === String(pid))
    .map((c) => c[1]);
}

/** Reads every setting back from the running server. */
export async function readBack(server, life) {
  const rows = [];
  const row = (name, expected, actual) => rows.push({ name, expected: String(expected), actual: String(actual), ok: String(expected) === String(actual) });
  const props = readProperties(life);
  for (const [k, v] of Object.entries(server.properties)) row(`server.properties ${k}`, v, props.get(k));
  row('server.properties server-port', life.port, props.get('server-port'));
  const rcon = await rconFor(server, life);
  try {
    for (const [rule, value] of Object.entries(rulesOf(server, life))) {
      const r = await rcon.command(`gamerule ${rule}`);
      row(`gamerule ${rule}`, value, r.match(/:\s*(\S+)\s*$/)?.[1] ?? r);
    }
    const d = await rcon.command('difficulty');
    row('difficulty (live)', server.properties.difficulty, d.match(/is (\w+)/)?.[1]?.toLowerCase() ?? d);
    const b = await rcon.command('worldborder get');
    row('world border width (live)', server.world_border, b.match(/(\d+)/)?.[1] ?? b);
  } finally { rcon.close(); }
  // Paper's /version answers asynchronously, so the version comes from this run's startup log.
  const startLog = readFileSync(path.join(life.dir, 'logs', 'latest.log'), 'utf8');
  row('minecraft version (log)', server.minecraft_version, startLog.match(/Starting minecraft server version (\S+)/)?.[1] ?? '?');
  row('paper build (log)', server.paper_build, startLog.match(/running Paper version [\d.]+-(\d+)-/)?.[1] ?? '?');
  row('plugin InhabitantRules: creepers break no blocks (log)', true, /\[InhabitantRules\] Creeper explosions break no blocks/.test(startLog));
  const ax = readAntiXray(life) ?? {};
  for (const [k, v] of Object.entries(server.anti_xray)) row(`anti-xray ${k}`, v, ax[k]);
  const pid = readFileSync(path.join(life.dir, 'server.pid'), 'utf8').trim();
  const addrs = listeningAddresses(pid);
  row('listens only on 127.0.0.1', true, addrs.length > 0 && addrs.every((a) => a.startsWith('127.0.0.1:')));
  rows.push({ name: 'listening sockets', expected: '', actual: addrs.join(' '), ok: true });
  return rows;
}
