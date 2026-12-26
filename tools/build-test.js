// npm run test:build -- <design> [--at x,z] [--facing south] [--kill-after <seconds>] — builds a test design
// (tools/designs/<design>.json) on real ground in the throwaway `skills` world, in survival, with bot Tester.
//
// --kill-after: the build process is killed that many seconds in, then started again; it must finish the house.
// The site is chosen once and kept in data/skills/build-<design>.json, so a second run continues the same house.
// Every placed block goes to the event log of `skills` with its part and a test project, so
// `npm run why -- skills x y z` can answer for it.
//
// Test equipment, not the character: it gives materials and tools with /give, and sets effects. The builder
// itself uses no command.
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig, lifeConfig, ROOT } from '../config/load.js';
import { rconFor } from '../server/paper.js';
import { EventLog } from '../mind/log.js';

const argv = process.argv.slice(2);
const opt = (name) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : null; };
const name = argv.find((a, i) => !a.startsWith('--') && !argv[i - 1]?.startsWith('--')) ?? 'cabin';
const config = loadConfig();
const life = lifeConfig(config, 'skills');
mkdirSync(life.dataDir, { recursive: true });
const siteFile = path.join(life.dataDir, `build-${name}.json`);

// ---------------------------------------------------------------- kill-and-continue: the parent
if (opt('kill-after') && !argv.includes('--child')) {
  const me = fileURLToPath(import.meta.url);
  const pass = argv.filter((a, i) => a !== '--kill-after' && argv[i - 1] !== '--kill-after');
  const run = (killAfterS) => new Promise((resolve) => {
    const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', me, ...pass, '--child'], { stdio: 'inherit', cwd: ROOT });
    let killed = false;
    const t = killAfterS ? setTimeout(() => { killed = true; console.log(`\n[test] killing the build process after ${killAfterS} s`); child.kill('SIGKILL'); }, killAfterS * 1000) : null;
    child.on('exit', (code) => { if (t) clearTimeout(t); resolve({ code, killed }); });
  });
  const first = await run(Number(opt('kill-after')));
  console.log(`[test] first run ended: ${first.killed ? 'killed' : `exit ${first.code}`}`);
  await new Promise((r) => setTimeout(r, 4000));
  const second = await run(0);
  console.log(`[test] second run ended: exit ${second.code}`);
  process.exit(second.code ?? 1);
}

// ---------------------------------------------------------------- one run
const design = JSON.parse(readFileSync(path.join(ROOT, 'tools', 'designs', `${name}.json`), 'utf8'));
const rcon = await rconFor(config.server, life);
const cmd = async (c) => { const r = (await rcon.command(c)).replace(/§./g, ''); if (/Unknown or incomplete|Incorrect argument|Expected/.test(r)) throw new Error(`${c}: ${r}`); return r; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const log = new EventLog(path.join(life.dataDir, 'life.db'), { lifeId: 'skills' });

process.chdir(path.join(ROOT, 'body'));
const { startBody } = await import('../body/inhabitant/body.js');
const { planFor, progress } = await import('../body/inhabitant/build/builder.js');
let chosenId = null;
const { bot, runner, quit } = await startBody({
  host: config.server.host, port: life.port, name: life.bot_name, version: config.server.minecraft_version, life: 'skills',
  emit: (kind, details) => {
    if (kind === 'block_placed') log.append({ source: 'body', kind, details: { ...details, build_id: chosenId }, cause_id: chosenId });
    else if (['death', 'kicked'].includes(kind)) console.log(`  body: ${kind} ${JSON.stringify(details)}`);
  },
});

const NAME = life.bot_name;
await cmd(`gamemode survival ${NAME}`);
await cmd(`effect give ${NAME} resistance infinite 4 true`);
await cmd(`effect give ${NAME} saturation infinite 1 true`);
await cmd(`effect give ${NAME} night_vision infinite 0 true`);

// the site: chosen on real ground once, then kept
let site;
if (existsSync(siteFile)) site = JSON.parse(readFileSync(siteFile, 'utf8'));
else {
  const [sx, sz] = (opt('at') ?? '-80,-80').split(',').map(Number);
  await cmd(`forceload add ${sx - 20} ${sz - 20} ${sx + 20} ${sz + 20}`);
  await cmd(`effect give ${NAME} slow_falling 30 0 true`);
  await cmd(`tp ${NAME} ${sx + 0.5} 200 ${sz + 0.5}`);
  await wait(3000);
  const { isEmpty } = await import('../body/inhabitant/build/place.js');
  const { createRequire } = await import('node:module');
  const Vec3 = createRequire(path.join(ROOT, 'body', 'package.json'))('vec3').Vec3;
  let gy = null;
  for (let y = 199; y > -60; y--) { const b = bot.blockAt(new Vec3(sx, y, sz)); if (b && !isEmpty(b) && !/leaves|_log$/.test(b.name)) { gy = y; break; } }
  if (gy == null) throw new Error('No ground found at the site.');
  site = { x: sx, y: gy, z: sz, facing: opt('facing') ?? 'south', design: name, chosen_at: new Date().toISOString() };
  writeFileSync(siteFile, JSON.stringify(site, null, 2));
  console.log(`[test] site for ${name}: ${JSON.stringify(site)}`);
}
await cmd(`forceload add ${site.x - 20} ${site.z - 20} ${site.x + 20} ${site.z + 20}`);
const args = { design, x: site.x, y: site.y, z: site.z, facing: site.facing };

// materials for what is still missing, a little more, scaffolding and tools
await cmd(`tp ${NAME} ${site.x + 0.5} ${site.y + 1} ${site.z + 4.5}`);
await wait(2500);
const { materialsNeeded } = await import('../body/inhabitant/build/builder.js');
const need = materialsNeeded(bot, planFor(bot, args));
await cmd(`clear ${NAME}`);
for (const [item, n] of Object.entries(need)) await cmd(`give ${NAME} ${item} ${Math.ceil(n * 1.2) + 4}`);
for (const it of ['dirt 64', 'iron_pickaxe', 'iron_shovel', 'iron_axe']) await cmd(`give ${NAME} ${it}`);
await wait(800);

// a test project, so the log can say why each block is there
let project = log.recent(200, 'project_set').reverse().find((e) => e.details?.test_build === name && e.details?.site === `${site.x},${site.y},${site.z}`);
if (!project) {
  const id = log.append({ source: 'harness', kind: 'project_set', details: { project: `Test build: ${design.purpose}`, finish: null, test_build: name, site: `${site.x},${site.y},${site.z}` } });
  project = { id };
}
chosenId = log.append({ source: 'harness', kind: 'action_chosen', details: { skill: 'build', args: { ...args, design: name }, why: 'test of the builder (npm run test:build)' }, cause_id: project.id });

const t0 = Date.now();
const before = progress(bot, args) ?? { right: 0, total: 0 };
console.log(`[test] ${name}: ${before.right}/${before.total} blocks already right`);
let res = null;
for (let i = 1; i <= 4; i++) {
  res = await runner.run('build', args);
  const p = progress(bot, args);
  console.log(`[test] build run ${i}: ${res.ok ? 'finished' : res.reason} ${res.missing ? JSON.stringify(res.missing) : ''} — ${p.right}/${p.total} right; ${JSON.stringify(res.details ?? {}).slice(0, 400)}`);
  if (res.ok || res.reason === 'needs_missing') break;
}
// looking at it: a picture, the build critic, and a repair round when it finds something, at most two
const critiques = [];
if (res.ok && !argv.includes('--no-look')) {
  const { loadEnv } = await import('../config/load.js');
  const { IdunTransport } = await import('../mind/idun.js');
  const { ModelQueue } = await import('../mind/queue.js');
  const { critique } = await import('../mind/critic.js');
  loadEnv();
  const queue = new ModelQueue({ config, transport: new IdunTransport({ baseUrl: config.idun.base_url, apiKey: process.env[config.idun.key_env] }), log });
  const plan = planFor(bot, args);
  const cx = Math.round(plan.blocks.reduce((n, b) => n + b.x, 0) / plan.blocks.length);
  const cz = Math.round(plan.blocks.reduce((n, b) => n + b.z, 0) / plan.blocks.length);
  const span = Math.max(...plan.blocks.map((b) => Math.max(Math.abs(b.x - cx), Math.abs(b.z - cz))));
  for (let round = 1; round <= 3; round++) {
    // aimed at mid-height, from far enough that the whole height fits in the picture
    const height = plan.size.top - site.y;
    const photo = await runner.run('photograph', { x: cx, y: site.y + Math.round(height / 2), z: cz, distance: Math.max(span + 7, Math.round(height * 1.6) + span) });
    if (!photo.ok) { console.log(`[test] no picture: ${photo.reason} ${String(photo.message).slice(-200)}`); break; }
    const c = await critique(queue, { design, file: photo.details.file, eventId: chosenId });
    critiques.push({ round, file: photo.details.file, ...c });
    log.append({ source: 'harness', kind: 'critique', details: { round, file: photo.details.file, ...c }, cause_id: chosenId });
    console.log(`[test] critic, round ${round}: looks like "${c.looks_like}"; acceptable ${c.acceptable}; ${c.problems.map((p) => `${p.where}: ${p.what}`).join(' | ') || 'no problems'}`);
    if (c.acceptable || round === 3) break;
    const again = await runner.run('build', args); // checks every block again and repairs what is off
    console.log(`[test] repair round ${round}: ${again.ok ? 'all right' : again.reason} ${JSON.stringify(again.details ?? {}).slice(0, 200)}`);
    // the builder repairs blocks; when it finds nothing to repair, what the critic sees is not its to fix: accept
    if (!again.details?.placed && !again.details?.cleared && !again.details?.repaired) { console.log('[test] nothing to repair; accepted with the critique logged'); break; }
  }
}
const after = progress(bot, args) ?? { right: 0, total: 0 };
log.append({ source: 'harness', kind: 'action_result', details: { ...res, args: { design: name } }, cause_id: chosenId });
const report = { design: name, site, critiques, ok: res.ok, reason: res.reason ?? null, right: after.right, total: after.total, minutes: Math.round((Date.now() - t0) / 6000) / 10, finished_at: new Date().toISOString() };
writeFileSync(path.join(ROOT, 'docs', 'measurements', `${new Date().toISOString().slice(0, 10)}-build-${name}.json`), JSON.stringify(report, null, 2));
console.log(`[test] ${JSON.stringify(report)}`);
rcon.close();
quit();
setTimeout(() => process.exit(res.ok ? 0 : 1), 800);
