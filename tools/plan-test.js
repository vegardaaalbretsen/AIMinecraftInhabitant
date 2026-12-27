// The whole way from a wish to a finished building, with the real mind and models, from bare hands on natural ground in
// the `dev` world, far from the lives there: node tools/plan-test.js [minutes] [x] [z] [log file]
// The wish is written here, for a test person only. It never reaches a character (rule 1).
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from '../config/load.js';
const from = (f) => import(pathToFileURL(path.join(process.env.SERVER_ROOT ?? ROOT, f)).href);
const { loadConfig, lifeConfig, loadEnv } = await import('../config/load.js'); const { rconFor } = await from('server/paper.js');
const { EventLog } = await import('../mind/log.js'); const { Mind } = await import('../mind/mind.js'); const { BodyLink } = await import('../mind/body_link.js');
const { ModelQueue } = await import('../mind/queue.js'); const { IdunTransport } = await import('../mind/idun.js'); const { whereIs } = await import('../body/inhabitant/interface.js');
const [minutes = '40', X = '-1500', Z = '1500', file = path.join(ROOT, 'data', `plan-test-${Date.now()}.db`)] = process.argv.slice(2);
const c = loadConfig(); const life = lifeConfig(c, 'dev'); const NAME = 'Planter'; loadEnv(process.env.ENV_FILE);
const rcon = await rconFor((await from('config/load.js')).loadConfig().server, (await from('config/load.js')).lifeConfig(c, 'dev')); const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const sheet = `- **Name:** ${NAME}\n- **Birth seed:** 1\n- **What is it like?** Calm, practical and thorough. It finishes what it begins and does not wander.\n- **What does it want?** One small stone hut to live in: one room of 5 by 5 with a door, walls 3 high, a floor and a flat roof, all of cobblestone. Nothing else.`;
process.chdir(path.join(ROOT, 'body')); const { startBody } = await import('../body/inhabitant/body.js');
let bot = null; const link = new BodyLink(); const log = new EventLog(file, { lifeId: 'plan-test', where: () => whereIs(bot) });
const say = console.log; console.log = () => {};
const t0 = Date.now(); const line = (s) => say(`${String(Math.round((Date.now() - t0) / 1000)).padStart(5)} s  ${s}`);
const emit = (kind, details = {}) => { try { log.append({ source: 'body', kind, details, where: whereIs(bot) }); } catch { log.append({ source: 'body', kind, details }); } link.receive({ type: 'event', kind, details, where: whereIs(bot) }); if (/death|error/.test(kind)) line(`${kind} ${JSON.stringify(details).slice(0, 300)}`); };
const body = await startBody({ host: '127.0.0.1', port: life.port, name: NAME, version: c.server.minecraft_version, emit, onBot: (b) => { bot = b; } }); bot = body.bot;
const resume = log.recent(1, 'plan_set').length > 0; // an old log: the same life goes on where it stopped
if (!resume) await rcon.command(`spreadplayers ${X} ${Z} 0 30 false ${NAME}`); await wait(4000);
const p = bot.entity.position.floored(); if (!resume) line(await rcon.command(`spawnpoint ${NAME} ${p.x} ${p.y} ${p.z}`)); if (!resume) await rcon.command(`clear ${NAME}`); line(`${resume ? 'goes on' : 'starts'} at ${p} with ${JSON.stringify(body.perceive().biome)}`);
const answer = { do_skill: (a) => body.runner.run(a.skill, a.args ?? {}), stop: () => body.runner.stop(), perceive: () => body.perceive(), skills: () => body.skills(), survey: (a) => body.survey(a), unknown_names: (a) => body.unknownNames(a) };
link.attach((m) => { const s = structuredClone(m); Promise.resolve().then(() => answer[s.name](s.args)).then((value) => link.receive({ type: 'reply', id: s.id, ok: true, value }), (e) => link.receive({ type: 'reply', id: s.id, ok: false, error: String(e?.stack ?? e) })); });
const queue = new ModelQueue({ config: c, transport: new IdunTransport({ baseUrl: c.idun.base_url, apiKey: process.env[c.idun.key_env] }), log });
const mind = new Mind({ log, queue, body: link, character: { name: NAME, sheet } }).start();
let last = log.recent(1)[0]?.id ?? 0; let done = false;
const SHOW = { plan_set: (d) => `PLAN${d.design ? ` ${JSON.stringify(d.design)}` : ''}\n${d.parts.map((x, i) => `          ${i + 1}. ${x.what} ${JSON.stringify(x.finish)}`).join('\n')}`, plan_kept: (d) => `plan kept, again ${JSON.stringify(d.do_again)}`, plan_part_done: (d) => `already done: part ${d.part + 1}, ${d.evidence}`,
  project_set: (d) => `PART ${d.part + 1}: ${d.project}`, project_finished: (d) => `DONE part ${d.part + 1}: ${d.evidence}`, project_failed: (d) => `FAILED ${d.why}`, project_stalled: (d) => `STALLED ${d.minutes} min`, model_answer_invalid: (d) => `unusable (${d.role}): ${String(d.problem).slice(0, 300)}`, mind_error: (d) => `ERROR ${d.message?.slice(0, 400)}`,
  action_result: (d) => `  ${d.skill} ${d.skill === 'build' ? JSON.stringify({ placed: d.details?.placed, out_of: d.details?.out_of, wrong: d.details?.wrong }) : JSON.stringify(d.args)} ${d.ok ? 'ok' : `${d.reason} ${(d.missing ?? []).join(', ').slice(0, 160)}`} ${JSON.stringify(d.gained ?? {})} ${Math.round(d.ms / 1000)} s` };
while (!done && Date.now() - t0 < Number(minutes) * 60_000) {
  await wait(2000);
  for (const e of log.db.prepare('SELECT id, kind, details FROM events WHERE id > ? ORDER BY id').all(last)) { last = e.id; const d = JSON.parse(e.details); if (SHOW[e.kind]) line(SHOW[e.kind](d)); if (e.kind === 'project_finished' && /blocks of the design stand/.test(d.evidence)) done = true; }
}
line(done ? 'PASS: the whole design stands, from bare hands' : 'NOT FINISHED in time'); line(`inventory ${JSON.stringify(body.perceive().inventory)}; survey ${JSON.stringify(mind.survey ?? null).slice(0, 500)}`);
await mind.stop(); body.quit(); rcon.close(); setTimeout(() => process.exit(0), 1000);
