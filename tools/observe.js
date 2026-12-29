// npm run observe -- <life> <life> … [--hours h] — somebody who sees the whole. Each character sees what stands before it
// and what it did itself; nobody saw that three houses stood in a heap with the hill torn up between them. The observer
// flies over where they live as a spectator, takes pictures, reads in their logs what they did, and tells people.
//
// It tells the characters nothing: it sees from the air what no player on the ground could, and what to do about it is
// theirs to choose. The lives must share one server. Everything is kept in data/_observer.
import path from 'node:path';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { ROOT, loadConfig, loadEnv, lifeConfig } from '../config/load.js';
import { rconFor } from '../server/paper.js';
import { IdunTransport } from '../mind/idun.js';
import { ModelQueue } from '../mind/queue.js';
import { EventLog } from '../mind/log.js';
import { parseAnswer } from '../mind/prompts.js';

const text = { type: 'string' };
export const REPORT_SCHEMA = { type: 'object', additionalProperties: false, required: ['sees', 'problems', 'good', 'progress'], properties: { sees: text, good: text, progress: text, problems: { type: 'array', maxItems: 8, items: { type: 'object', additionalProperties: false, required: ['what', 'where', 'shown_by'], properties: { what: text, where: text, shown_by: { enum: ['picture', 'log'] } } } } } };

/** Places close together are one view. @param {{x:number,y:number,z:number}[]} places */
export function views(places, apart = 24) {
  const out = []; for (const p of places) { const v = out.find((o) => Math.hypot(o.x - p.x, o.z - p.z) < apart); if (v) v.of.push(p); else out.push({ ...p, of: [p] }); }
  return out.map((v) => { const mid = (k) => Math.round(v.of.reduce((s, p) => s + p[k], 0) / v.of.length); return { x: mid('x'), y: mid('y'), z: mid('z') }; });
}

/** Which way to look from one place to another, as the game counts it: down is below 0. */
export const aimAt = (from, to) => ({ yaw: Math.atan2(from.x - to.x, from.z - to.z), pitch: Math.atan2(to.y - from.y, Math.hypot(to.x - from.x, to.z - from.z)) });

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
problems: what an ordinary player would shake their head at, the worst first: ruins, open walls and roofs, torn up ground, things left lying about, buildings in each other's way, places nothing leads to, work that fails again and again or takes very long. where: how to find it in which picture, or in whose log. shown_by: picture or log.
good: what has turned out well, or that nothing has.
progress: whether what they did in these hours led anywhere, by the numbers.
What they ought to want or to build is not yours to say. A picture may leave out what lies behind or inside. Answer with JSON only.`;
  return [{ role: 'system', content: system }, { role: 'user', content: [{ type: 'text', text: JSON.stringify(facts, null, 1) }, ...images.map((b) => ({ type: 'image_url', image_url: { url: `data:image/jpeg;base64,${b.toString('base64')}` } }))] }];
}

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
export function page(r) {
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>The observer</title><style>body{font:16px/1.5 system-ui;max-width:60rem;margin:2rem auto;padding:0 1rem;color:#222;background:#fafaf7}img{width:100%;border-radius:6px;margin:.5rem 0}table{border-collapse:collapse}td,th{padding:.2rem .8rem .2rem 0;text-align:left}@media(prefers-color-scheme:dark){body{color:#ddd;background:#1b1c1a}}</style><h1>The observer, ${esc(r.at.slice(0, 16).replace('T', ' '))} UTC</h1><p>${esc(r.sees)}</p><h2>Problems</h2><ol>${r.problems.map((p) => `<li><b>${esc(p.what)}</b><br>${esc(p.where)} (${esc(p.shown_by)})</li>`).join('')}</ol><h2>What is good</h2><p>${esc(r.good)}</p><h2>Progress</h2><p>${esc(r.progress)}</p>${r.pictures.map((f, i) => `<h3>Picture ${i + 1}</h3><img src="${esc(f)}" alt="">`).join('')}${Object.entries(r.facts.people).map(([n, d]) => `<h2>${esc(n)}</h2><p>${esc(d.goal)}</p><table><tr><th>Action<th>worked<th>did not<th>minutes</tr>${Object.entries(d.skills).sort((a, b) => b[1].minutes - a[1].minutes).map(([k, s]) => `<tr><td>${esc(k)}<td>${s.ok}<td>${s.not}<td>${s.minutes}</tr>`).join('')}</table>`).join('')}</html>`;
}

async function main() {
  const args = process.argv.slice(2); const h = args.indexOf('--hours'); const hours = h >= 0 ? Number(args.splice(h, 2)[1]) : 2; if (!args.length || !(hours > 0)) throw new Error('Use: npm run observe -- <life> <life> … [--hours h]');
  loadEnv(); const config = loadConfig(); const lives = args.map((n) => lifeConfig(config, n)); if (new Set(lives.map((l) => l.port)).size > 1) throw new Error('These lives are not on one server');
  const since = new Date(Date.now() - hours * 3600_000).toISOString(); const people = {}; const homes = [];
  for (const [i, l] of lives.entries()) { const db = new DatabaseSync(path.join(l.dataDir, 'life.db'), { readOnly: true }); people[args[i]] = did(db, since); const home = db.prepare("SELECT details FROM events WHERE kind = 'home_set' ORDER BY id DESC LIMIT 1").get(); if (home) homes.push(JSON.parse(home.details)); db.close(); }
  if (!homes.length) throw new Error('None of them has a home to look at yet');
  const dir = path.join(ROOT, 'data', '_observer'); mkdirSync(dir, { recursive: true }); const at = new Date().toISOString(); const stamp = at.slice(0, 19).replace(/:/g, '-');
  const rcon = await rconFor(config.server, lives[0]); const need = createRequire(path.join(ROOT, 'body', 'package.json')); const { draw, turnForCamera } = await import('../body/inhabitant/build/photo.js');
  const bot = need('mineflayer').createBot({ host: config.server.host, port: lives[0].port, username: 'Onlooker', version: config.server.minecraft_version, auth: 'offline' }); bot.physicsEnabled = false; const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const pictures = [];
  try {
    await new Promise((ok, no) => { bot.once('spawn', ok); bot.once('kicked', (x) => no(new Error(`Not let in: ${JSON.stringify(x)}`))); bot.once('error', no); }); bot.on('error', () => {}); await rcon.command('gamemode spectator Onlooker'); const release = await turnForCamera(bot);
    try {
      for (const v of views(homes).slice(0, 3)) for (const [dx, dz] of [[24, 24], [-24, -24]]) {
        const p = { x: v.x + dx, y: v.y + 24, z: v.z + dz }; await rcon.command(`tp Onlooker ${p.x} ${p.y} ${p.z}`); await wait(4000); const aim = aimAt(p, v); const hold = setInterval(() => { bot.entity.position.set(p.x, p.y, p.z); bot.entity.velocity.set(0, 0, 0); Object.assign(bot.entity, aim); }, 5); // nothing holds it up there
        try { await wait(800); const f = `${stamp}-${pictures.length + 1}.jpg`; await draw(bot, path.join(dir, f)); pictures.push(f); } finally { clearInterval(hold); }
      }
    } finally { release(); }
  } finally { bot.quit(); rcon.close(); }
  const log = new EventLog(path.join(dir, 'life.db'), { lifeId: '_observer' }); const queue = new ModelQueue({ config, transport: new IdunTransport({ baseUrl: config.idun.base_url, apiKey: process.env[config.idun.key_env] }), log }); const facts = { hours, people };
  const res = await queue.call('observer', { messages: reportMessages(facts, pictures.map((f) => readFileSync(path.join(dir, f)))), response_format: { type: 'json_schema', json_schema: { name: 'report', strict: true, schema: REPORT_SCHEMA } }, max_tokens: config.roles.observer.max_tokens, temperature: 0.2 }, {});
  const r = { at, ...parseAnswer(res.text), pictures, facts }; writeFileSync(path.join(dir, `${stamp}.json`), JSON.stringify(r, null, 1)); writeFileSync(path.join(dir, 'latest.html'), page(r));
  console.log(`${r.sees}\n\nProblems:\n${r.problems.map((p) => `- ${p.what} (${p.where}; ${p.shown_by})`).join('\n')}\n\nGood: ${r.good}\n\nProgress: ${r.progress}\n\nWith pictures: ${path.join(dir, 'latest.html')}`); process.exit(0);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))) main().catch((e) => { console.error(e.message); process.exit(1); });
