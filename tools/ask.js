// Asks a character about its past: npm run ask -- <life> "question". The answer names the events behind it, which are
// printed below it so a person can check them. Several questions: --file <one per line>. A copy: --db <file> --as <character>.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { loadConfig, loadEnv, lifeConfig, ROOT } from '../config/load.js';
import { EventLog } from '../mind/log.js';
import { ModelQueue } from '../mind/queue.js';
import { IdunTransport } from '../mind/idun.js';
import { Memory } from '../mind/memory.js';
import { birthSeed } from '../mind/impressions.js';
import { loadCharacter } from '../mind/life.js';
import { answer } from '../mind/answer.js';
import { eventLine } from '../mind/nightshift.js';

const argv = process.argv.slice(2); const opt = (n) => { const i = argv.indexOf(n); return i < 0 ? null : argv.splice(i, 2)[1]; };
const file = opt('--file'); const db = opt('--db'); const as = opt('--as');
const config = loadConfig(); loadEnv(process.env.ENV_FILE ?? path.join(ROOT, '.env'));
const life = db ? null : lifeConfig(config, argv.shift());
const questions = file ? readFileSync(file, 'utf8').split(/\r?\n/).filter((l) => l.trim()) : [argv.join(' ')].filter(Boolean);
if (!questions.length) { console.log('npm run ask -- <life> "question"'); process.exit(1); }
const character = loadCharacter(as ?? life.character);
const log = new EventLog(db ?? path.join(life.dataDir, 'life.db'), { lifeId: life?.name ?? 'copy' });
const memory = new Memory({ log, seed: birthSeed(character.sheet), temper: character.temper });
const queue = new ModelQueue({ config, transport: new IdunTransport({ baseUrl: config.idun.base_url, apiKey: process.env[config.idun.key_env] }), log });
const last = log.db.prepare('SELECT mc_day, mc_time, dimension, x, y, z FROM events WHERE mc_day IS NOT NULL ORDER BY id DESC LIMIT 1').get();
const answers = await Promise.all(questions.map((question) => answer({ memory, queue, character, question, where: last }).catch((e) => ({ answer: `(no answer: ${e.message})`, event_ids: [] }))));
answers.forEach((a, i) => {
  console.log(`\n${i + 1}. ${questions[i]}\n   ${character.name}: ${a.answer}`);
  if (a.withheld) console.log(`   (held back: "${a.withheld.answer}" because ${a.withheld.problem})`);
  for (const id of a.event_ids.slice(0, 6)) console.log(`   ${eventLine(log.get(id)).slice(0, 260)}`);
});
queue.close(); log.close(); process.exit(0);
