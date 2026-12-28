// Talks with a character on a COPY of its life, without Minecraft: node tools/talk-test.js <life> [--file <lines>] [--parallel n]
// Each line is a conversation of its own, unless it starts with "+", which goes on with the last one. Makes model calls.
import { readFileSync, mkdtempSync, copyFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { loadConfig, loadEnv, lifeConfig, ROOT } from '../config/load.js';
import { EventLog } from '../mind/log.js';
import { ModelQueue } from '../mind/queue.js';
import { IdunTransport } from '../mind/idun.js';
import { Mind } from '../mind/mind.js';
import { FakeBody } from '../mind/fake_body.js';
import { loadCharacter, kinOf } from '../mind/life.js';
import { eventLine } from '../mind/nightshift.js';
import { describeSkills } from '../body/inhabitant/skills.js';

const argv = process.argv.slice(2); const opt = (n) => { const i = argv.indexOf(n); return i < 0 ? null : argv.splice(i, 2)[1]; };
const file = opt('--file'); const parallel = Number(opt('--parallel') ?? 3); const data = opt('--data') ?? path.join(ROOT, 'data');
const config = loadConfig(); loadEnv(process.env.ENV_FILE ?? path.join(ROOT, '.env')); const life = lifeConfig(config, argv[0]);
const talks = []; for (const l of readFileSync(file, 'utf8').split(/\r?\n/).filter((x) => x.trim())) { if (l.startsWith('+')) talks.at(-1).push(l.slice(1).trim()); else talks.push([l.trim()]); }
const dir = mkdtempSync(path.join(os.tmpdir(), 'talk-')); const copy = path.join(dir, 'life.db').replace(/\\/g, '/');
{ const src = new DatabaseSync(path.join(data, life.name, 'life.db'), { readOnly: true }); src.exec(`VACUUM INTO '${copy}'`); src.close(); const c = new DatabaseSync(copy); c.exec('DROP TABLE model_calls; VACUUM'); c.close(); }
const character = loadCharacter(life.character); const times = []; const out = [];

async function run(lines, i) {
  const db = path.join(dir, `${i}.db`).replace(/\\/g, '/'); copyFileSync(copy, db);
  const last = new DatabaseSync(db, { readOnly: true }); const seen = JSON.parse(last.prepare("SELECT details FROM events WHERE kind = 'choice_input' ORDER BY id DESC LIMIT 1").get().details); last.close();
  const p = seen.perception; const log = new EventLog(db, { lifeId: 'copy', where: () => p.where }); const queue = new ModelQueue({ config, transport: new IdunTransport({ baseUrl: config.idun.base_url, apiKey: process.env[config.idun.key_env] }), log });
  const body = new FakeBody({ perception: p }); const mind = new Mind({ log, queue, body: body.link, character, skills: describeSkills(), botName: life.bot_name, kin: kinOf(config, life) });
  mind.restore(); mind.running = true; await mind.state; const from = log.recent(1)[0].id; mind.state.perception = p;
  log.append({ source: 'body', kind: 'person_near', details: { name: 'Visitor', distance: 3 } }); mind.near.set('Visitor', Date.now());
  const said = [`\n${i + 1}.`];
  for (const text of lines) {
    const h = { from: 'Visitor', text, private: false, distance: 3 }; const id = log.append({ source: 'body', kind: 'heard', details: h }); mind.onBodyEvent('heard', h, p.where);
    await mind.talker.work; const t0 = Date.now(); const small = () => log.recent(5, 'request_heard').some((e) => e.id > id && e.details.size === 'small');
    while (small() && !log.recent(5, 'request_answered').some((e) => e.id > id) && Date.now() - t0 < 40_000) await new Promise((r) => setTimeout(r, 100));
    await new Promise((r) => setTimeout(r, 20)); await mind.talker.work; said.push(`   > ${text}`);
    for (const e of log.recent(40).filter((x) => x.id > id && ['said', 'unsaid', 'request_heard', 'request_answered', 'promise_made', 'told_to_stop', 'mind_error'].includes(x.kind))) {
      const d = e.details; if (e.kind === 'said') { times.push(d.ms); said.push(`   ${character.name}: ${d.text}   (${d.ms} ms)`); if (d.withheld) said.push(`     held back: "${d.withheld.reply}" because ${d.withheld.problem}`); for (const x of d.event_ids.slice(0, 4)) said.push(`     ${eventLine(log.get(x)).slice(0, 230)}`); }
      else said.push(`     [${e.kind} ${JSON.stringify(d).slice(0, 330)}]`);
    }
  }
  queue.close(); log.close(); out[i] = said.join('\n'); void from;
}
const left = talks.map((t, i) => [t, i]); await Promise.all(Array.from({ length: parallel }, async () => { while (left.length) { const [t, i] = left.shift(); await run(t, i).catch((e) => { out[i] = `\n${i + 1}. ${t[0]}\n   FAILED ${e.stack}`; }); } }));
console.log(out.join('\n')); times.sort((a, b) => a - b);
console.log(`\nanswers ${times.length}, median ${times[Math.floor(times.length / 2)]} ms, 9 of 10 within ${times[Math.floor(times.length * 0.9)]} ms, slowest ${times.at(-1)} ms`); try { rmSync(dir, { recursive: true, force: true }); } catch { /* a copy is still open */ } process.exit(0);
