// Lets the night shift write days of a COPY of a life, with the real model, to judge the diary before a life gets it:
//   node tools/night-trial.js <copy of life.db> <character> [days]
// The copy is copied once more, so the same days can be written again. Never give it a file in data/<life>/.
import { copyFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { loadConfig, loadEnv, ROOT } from '../config/load.js';
import { EventLog } from '../mind/log.js';
import { ModelQueue } from '../mind/queue.js';
import { IdunTransport } from '../mind/idun.js';
import { Memory } from '../mind/memory.js';
import { NightShift } from '../mind/nightshift.js';
import { birthSeed, thingNamed } from '../mind/impressions.js';
import { catchUp } from '../mind/remember.js';
import { loadCharacter } from '../mind/life.js';

const [file, who, days = '1'] = process.argv.slice(2);
if (!file || !who || path.basename(file) === 'life.db') { console.log('Give a copy of a life.db (under another name) and a character'); process.exit(1); }
const copy = `${file}.trial`; for (const x of ['', '-wal', '-shm']) rmSync(copy + x, { force: true }); copyFileSync(file, copy);
const config = loadConfig(); loadEnv(process.env.ENV_FILE ?? path.join(ROOT, '.env'));
let where = null; const log = new EventLog(copy, { lifeId: 'trial', where: () => where });
const character = loadCharacter(who); const memory = new Memory({ log, seed: birthSeed(character.sheet), temper: character.temper });
const queue = new ModelQueue({ config, transport: new IdunTransport({ baseUrl: config.idun.base_url, apiKey: process.env[config.idun.key_env] }), log });
console.log('facts from its log:', catchUp(memory));
// What it has met is only known from what its events name: enough for a trial.
const names = new Set(); for (const r of log.db.prepare("SELECT details FROM events WHERE kind IN ('action_result','danger','damaged')").all()) for (const m of r.details.matchAll(/[a-z]+(_[a-z]+)*/g)) names.add(m[0]);
memory.meet([...new Set([...names].map(thingNamed).filter(Boolean))]);
const night = new NightShift({ memory, queue, character });
const today = log.db.prepare('SELECT MAX(mc_day) d FROM events').get().d;
for (let i = 0; i < Number(days); i++) {
  const day = night.nextDay(today, 24000); if (day == null) break;
  const t = Date.now(); const first = log.db.prepare('SELECT MAX(id) n FROM events').get().n;
  where = { mc_day: day, mc_time: 12000 };
  try { await night.writeDay(day); if (await night.writeChapter()) console.log('CHAPTER', log.db.prepare('SELECT lines FROM chapters ORDER BY id DESC LIMIT 1').get().lines); } catch (e) { console.log(`day ${day}: ${e.message}`); break; }
  const d = log.db.prepare('SELECT * FROM diary ORDER BY id DESC LIMIT 1').get();
  console.log(`\n===== ${character.name}, day ${day}, ${Math.round((Date.now() - t) / 1000)} s\nDIARY\n${JSON.parse(d.lines).map((l) => `  ${l.text}  [${l.event_ids.join(' ')}]`).join('\n')}\nINSIGHTS\n${JSON.parse(d.insights).map((l) => `  ${l.text}  [${l.event_ids.join(' ')}]`).join('\n')}`);
  for (const e of log.recent(200).filter((x) => x.id > first && /reject|taste_changed/.test(x.kind))) console.log(`${e.kind}: ${JSON.stringify(e.details).slice(0, 330)}`);
}
const n = (t) => log.db.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n;
console.log(`\nepisodes ${n('episodes')}, with vectors ${log.db.prepare('SELECT COUNT(*) n FROM episodes WHERE embedding IS NOT NULL').get().n}, facts ${n('facts')}, impressions ${n('impressions')}`);
queue.close(); log.close(); process.exit(0);
