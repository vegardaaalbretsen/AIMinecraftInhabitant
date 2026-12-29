// npm run observe -- <life> <life> … [--hours h] [--every minutes] — somebody who sees the whole. Each character sees what stands before it
// and what it did itself; nobody saw that three houses stood in a heap with the hill torn up between them. The observer
// flies over where they live as a spectator, takes pictures, reads in their logs what they did, and tells people.
//
// It tells the characters nothing: it sees from the air what no player on the ground could, and what to do about it is
// theirs to choose. With --every it goes round again and again until Ctrl+C, and each time holds what it sees against
// its report before. The lives must share one server. Everything is kept in data/_observer.
import path from 'node:path';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import os from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { ROOT, loadConfig, loadEnv, lifeConfig } from '../config/load.js';
import { rconFor } from '../server/paper.js';
import { IdunTransport } from '../mind/idun.js';
import { ModelQueue } from '../mind/queue.js';
import { EventLog } from '../mind/log.js';
import { parseAnswer } from '../mind/prompts.js';

const text = { type: 'string' };
export const REPORT_SCHEMA = { type: 'object', additionalProperties: false, required: ['sees', 'since_last', 'problems', 'good', 'progress'], properties: { sees: text, since_last: text, good: text, progress: text, problems: { type: 'array', maxItems: 8, items: { type: 'object', additionalProperties: false, required: ['what', 'where', 'shown_by'], properties: { what: text, where: text, shown_by: { enum: ['picture', 'log'] } } } } } };

/** Places close together are one view. @param {{x:number,y:number,z:number}[]} places */
export function views(places, apart = 24) {
  const out = []; for (const p of places) { const v = out.find((o) => Math.hypot(o.x - p.x, o.z - p.z) < apart); if (v) v.of.push(p); else out.push({ ...p, of: [p] }); }
  return out.map((v) => { const mid = (k) => Math.round(v.of.reduce((s, p) => s + p[k], 0) / v.of.length); return { x: mid('x'), y: mid('y'), z: mid('z') }; });
}

/** Which way to look from one place to another, as the game counts it: down is below 0. */
export const aimAt = (from, to) => ({ yaw: Math.atan2(from.x - to.x, from.z - to.z), pitch: Math.atan2(to.y - from.y, Math.hypot(to.x - from.x, to.z - from.z)) });

/** Waits until the land round a place has come, as far as a picture shows it: a house cut off at its edge was taken for a wall hanging in the air. Gives how many pieces did not come. */
export async function landThere(bot, p, wait, tries = 60) {
  const cx = Math.floor(p.x / 16); const cz = Math.floor(p.z / 16); const lacking = () => { let n = 0; for (let x = cx - 4; x <= cx + 4; x++) for (let z = cz - 4; z <= cz + 4; z++) if (!bot.world.getColumn(x, z)) n++; return n; };
  await wait(1500); for (let i = 0; i < tries && lacking(); i++) await wait(400); await wait(800); return lacking();
}

/** What a life did since a moment, counted from its log. @param {any} db @param {string} since */
export function did(db, since) {
  const rows = db.prepare('SELECT kind, details FROM events WHERE real_time >= ? ORDER BY id').all(since).map((r) => ({ kind: r.kind, d: JSON.parse(r.details ?? '{}') })); const n = (k) => rows.filter((r) => r.kind === k).length; const skills = {};
  for (const r of rows) if (r.kind === 'action_result') { const s = skills[r.d.skill] ??= { ok: 0, not: 0, minutes: 0 }; s[r.d.ok ? 'ok' : 'not']++; s.minutes += (r.d.ms ?? 0) / 60_000; if (r.d.details?.placed) s.blocks_placed = (s.blocks_placed ?? 0) + r.d.details.placed; if (!r.d.ok) { const w = r.d.missing?.length ? `refused, it lacked: ${r.d.missing.join(', ')}` : String(r.d.message ?? r.d.reason ?? '').trim().split('\n').at(-1); s.last_time_not = w.slice(0, 200); } }
  for (const s of Object.values(skills)) s.minutes = +s.minutes.toFixed(1); const last = (k) => { const r = db.prepare('SELECT details FROM events WHERE kind = ? ORDER BY id DESC LIMIT 1').get(k); return r ? JSON.parse(r.details) : null; };
  return { goal: last('goal_set')?.goal ?? null, project: last('project_set')?.project ?? last('project_set')?.what ?? null, projects_finished: n('project_finished'), projects_failed: n('project_failed'), lines_said: n('said'), skills };
}

export function reportMessages(facts, images) {
  const system = `You are an observer of a Minecraft survival world in which a few characters live as ordinary players and choose for themselves what to do. The pictures are taken from the air over the place where they live; the numbers are counted from their logs. In them, not means that an action did not get all the way: it may still have done much of its work (blocks_placed), or have been refused at once and cost no time. You write for the people who build the characters' minds and want to know how the world really looks and what gets in the way.

sees: what the pictures show, plainly, in three or four sentences. Say nothing they do not show.
since_last: last_report holds what you found wrong before. Go through it: what is put right, what is still there, what is worse, and what the pictures do not let you tell. Where there is no last_report, say that this is the first.
problems: what an ordinary player would shake their head at, the worst first: ruins, open walls and roofs, torn up ground, things left lying about, buildings in each other's way, places nothing leads to, work that fails again and again or takes very long. where: how to find it in which picture, or in whose log. shown_by: picture or log.
good: what has turned out well, or that nothing has.
progress: whether what they did in these hours led anywhere, by the numbers.
The land in a picture ends where it was not drawn: a wall or a roof cut off straight at such an edge, or somebody in the empty sky beyond it, is no fault, and what you said of it before was none either. A slope in steps of one block is how every hill here looks. What they ought to want or to build is not yours to say. A picture may leave out what lies behind or inside. Answer with JSON only.`;
  return [{ role: 'system', content: system }, { role: 'user', content: [{ type: 'text', text: JSON.stringify(facts, null, 1) }, ...images.map((b) => ({ type: 'image_url', image_url: { url: `data:image/jpeg;base64,${b.toString('base64')}` } }))] }];
}

/** The newest report on any of these lives, to hold the new one against. @param {string} dir @param {string[]} lives */
export function lastReport(dir, lives) {
  let files = []; try { files = readdirSync(dir).filter((f) => /^\d{4}-.*\.json$/.test(f)).sort().reverse(); } catch { return null; }
  for (const f of files) { try { const r = JSON.parse(readFileSync(path.join(dir, f), 'utf8')); if (lives.some((l) => r.facts?.people?.[l])) return { at: r.at, problems: r.problems }; } catch { /* half written: the one before it */ } }
  return null;
}

/** Takes a flag and its number out of the arguments. */
export function flag(args, name, otherwise) { const i = args.indexOf(name); if (i < 0) return otherwise; const n = Number(args.splice(i, 2)[1]); if (!(n > 0)) throw new Error(`${name} needs a number above 0`); return n; }

const FREE_MB = 400; // the camera needs some of it, and the lives come first
/** Goes round until it is stopped. Every round is a process of its own: what the camera takes is given back, and a round that fails costs only itself. */
async function rounds(args, every) {
  if (every < 10) throw new Error('--every needs at least 10 minutes: it costs a model call each time');
  for (let n = 1; ; n++) {
    const free = Math.round(os.freemem() / 1048576); const next = Date.now() + every * 60_000; console.log(`\n=== Round ${n}, ${new Date().toLocaleTimeString('en-GB')} ===`);
    if (free < FREE_MB) console.log(`Left out: only ${free} MB of memory is free.`);
    else { const code = await new Promise((ok) => { const c = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', process.argv[1], ...args], { stdio: 'inherit', windowsHide: true }); const late = setTimeout(() => c.kill(), 8 * 60_000); c.once('error', () => ok('?')); c.once('exit', (x) => { clearTimeout(late); ok(x); }); }); if (code !== 0) console.log(`This round came to nothing (${code}); the next one is tried all the same.`); }
    console.log(`Next round at ${new Date(next).toLocaleTimeString('en-GB')}. Ctrl+C stops it.`); await new Promise((r) => setTimeout(r, Math.max(1000, next - Date.now())));
  }
}

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
export function page(r) {
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>The observer</title><style>body{font:16px/1.5 system-ui;max-width:60rem;margin:2rem auto;padding:0 1rem;color:#222;background:#fafaf7}img{width:100%;border-radius:6px;margin:.5rem 0}table{border-collapse:collapse}td,th{padding:.2rem .8rem .2rem 0;text-align:left}@media(prefers-color-scheme:dark){body{color:#ddd;background:#1b1c1a}}</style><h1>The observer, ${esc(r.at.slice(0, 16).replace('T', ' '))} UTC</h1><p>${esc(r.sees)}</p><h2>Since last time</h2><p>${esc(r.since_last)}</p><h2>Problems</h2><ol>${r.problems.map((p) => `<li><b>${esc(p.what)}</b><br>${esc(p.where)} (${esc(p.shown_by)})</li>`).join('')}</ol><h2>What is good</h2><p>${esc(r.good)}</p><h2>Progress</h2><p>${esc(r.progress)}</p>${r.pictures.map((f, i) => `<h3>Picture ${i + 1}</h3><img src="${esc(f)}" alt="">`).join('')}${Object.entries(r.facts.people).map(([n, d]) => `<h2>${esc(n)}</h2><p>${esc(d.goal)}</p><table><tr><th>Action<th>worked<th>did not<th>minutes</tr>${Object.entries(d.skills).sort((a, b) => b[1].minutes - a[1].minutes).map(([k, s]) => `<tr><td>${esc(k)}<td>${s.ok}<td>${s.not}<td>${s.minutes}</tr>`).join('')}</table>`).join('')}</html>`;
}

async function main() {
  const args = process.argv.slice(2); const every = flag(args, '--every', 0); const all = [...args]; const hours = flag(args, '--hours', 2); if (!args.length) throw new Error('Use: npm run observe -- <life> <life> … [--hours h] [--every minutes]');
  if (every) return rounds(all, every);
  loadEnv(); const config = loadConfig(); const lives = args.map((n) => lifeConfig(config, n)); if (new Set(lives.map((l) => l.port)).size > 1) throw new Error('These lives are not on one server');
  const since = new Date(Date.now() - hours * 3600_000).toISOString(); const people = {}; const homes = [];
  for (const [i, l] of lives.entries()) { const db = new DatabaseSync(path.join(l.dataDir, 'life.db'), { readOnly: true }); people[args[i]] = did(db, since); const home = db.prepare("SELECT details FROM events WHERE kind = 'home_set' ORDER BY id DESC LIMIT 1").get(); if (home) homes.push(JSON.parse(home.details)); db.close(); }
  if (!homes.length) throw new Error('None of them has a home to look at yet');
  const dir = path.join(ROOT, 'data', '_observer'); mkdirSync(dir, { recursive: true }); const at = new Date().toISOString(); const stamp = at.slice(0, 19).replace(/:/g, '-');
  const rcon = await rconFor(config.server, lives[0]); const need = createRequire(path.join(ROOT, 'body', 'package.json')); const { draw, turnForCamera } = await import('../body/inhabitant/build/photo.js');
  const bot = need('mineflayer').createBot({ host: config.server.host, port: lives[0].port, username: 'Onlooker', version: config.server.minecraft_version, auth: 'offline' }); bot.physicsEnabled = false; const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const pictures = []; let cut = 0;
  try {
    await new Promise((ok, no) => { bot.once('spawn', ok); bot.once('kicked', (x) => no(new Error(`Not let in: ${JSON.stringify(x)}`))); bot.once('error', no); }); bot.on('error', () => {}); await rcon.command('gamemode spectator Onlooker'); const release = await turnForCamera(bot);
    try {
      for (const v of views(homes).slice(0, 3)) for (const [dx, dz] of [[24, 24], [-24, -24]]) {
        const p = { x: v.x + dx, y: v.y + 24, z: v.z + dz }; await rcon.command(`tp Onlooker ${p.x} ${p.y} ${p.z}`); const aim = aimAt(p, v); const hold = setInterval(() => { bot.entity.position.set(p.x, p.y, p.z); bot.entity.velocity.set(0, 0, 0); Object.assign(bot.entity, aim); }, 5); // nothing holds it up there
        try { cut += await landThere(bot, p, wait); const f = `${stamp}-${pictures.length + 1}.jpg`; await draw(bot, path.join(dir, f)); pictures.push(f); } finally { clearInterval(hold); }
      }
    } finally { release(); }
  } finally { bot.quit(); rcon.close(); }
  const log = new EventLog(path.join(dir, 'life.db'), { lifeId: '_observer' }); const queue = new ModelQueue({ config, transport: new IdunTransport({ baseUrl: config.idun.base_url, apiKey: process.env[config.idun.key_env] }), log }); const facts = { hours, people, last_report: lastReport(dir, args), land_missing_in_pictures: cut };
  const res = await queue.call('observer', { messages: reportMessages(facts, pictures.map((f) => readFileSync(path.join(dir, f)))), response_format: { type: 'json_schema', json_schema: { name: 'report', strict: true, schema: REPORT_SCHEMA } }, max_tokens: config.roles.observer.max_tokens, temperature: 0.2 }, {});
  const r = { at, ...parseAnswer(res.text), pictures, facts }; writeFileSync(path.join(dir, `${stamp}.json`), JSON.stringify(r, null, 1)); writeFileSync(path.join(dir, 'latest.html'), page(r));
  console.log(`${r.sees}\n\nSince last time: ${r.since_last}\n\nProblems:\n${r.problems.map((p) => `- ${p.what} (${p.where}; ${p.shown_by})`).join('\n')}\n\nGood: ${r.good}\n\nProgress: ${r.progress}\n\nWith pictures: ${path.join(dir, 'latest.html')}`); process.exit(0);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))) main().catch((e) => { console.error(e.message); process.exit(1); });
