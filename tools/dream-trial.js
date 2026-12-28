// What would a character dream of? Asks for the dream of its life from what its log says it was last told, and writes
// nothing into any life: node tools/dream-trial.js <life> [times] [--data dir]   (makes model calls)
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { loadConfig, loadEnv, ROOT } from '../config/load.js';
import { EventLog } from '../mind/log.js';
import { ModelQueue } from '../mind/queue.js';
import { IdunTransport } from '../mind/idun.js';
import { loadCharacter } from '../mind/life.js';
import { tallies } from '../mind/own.js';
import { parseAnswer } from '../mind/prompts.js';
import { DREAM_SCHEMA, dreamMessages, checkDream } from '../mind/dream.js';

const argv = process.argv.slice(2); const at = argv.indexOf('--data'); const data = at < 0 ? path.join(ROOT, 'data') : argv.splice(at, 2)[1];
const [life, times = '2'] = argv; const config = loadConfig(); loadEnv(process.env.ENV_FILE ?? path.join(ROOT, '.env'));
const db = new DatabaseSync(path.join(data, life, 'life.db'), { readOnly: true });
const input = JSON.parse(db.prepare("SELECT details FROM events WHERE kind = 'choice_input' ORDER BY id DESC LIMIT 1").get().details);
const character = loadCharacter(config.lives[life].character); const log = new EventLog(':memory:', { lifeId: 'trial' });
const queue = new ModelQueue({ config, transport: new IdunTransport({ baseUrl: config.idun.base_url, apiKey: process.env[config.idun.key_env] }), log });
const messages = dreamMessages({ ...input, sheet: character.sheet, dream: null, facts: tallies({ db }), trigger: 'it has lived here for some days now, and has never asked itself what its life is to be about' });
const role = config.roles.director;
await Promise.all(Array.from({ length: Number(times) }, async (_, i) => {
  const t = Date.now(); const res = await queue.call('director', { messages, response_format: { type: 'json_schema', json_schema: { name: 'dream', strict: true, schema: DREAM_SCHEMA } }, max_tokens: role.max_tokens, temperature: 0.9, reasoning_effort: role.reasoning_effort });
  const a = parseAnswer(res.text); console.log(`\n===== ${character.name} ${i + 1}, ${Math.round((Date.now() - t) / 1000)} s, ${checkDream(a, null, input.perception, {}) ?? 'usable'}\nCONSIDERED\n- ${a.considered.join('\n- ')}\nDREAM ${a.dream}\nGROWS FROM ${a.grows_from}\nOTHER LIFE ${a.other_life}\nSHOWS ${a.shows.map((s) => `${s.what} ${JSON.stringify(s.finish)}`).join(' | ')}`);
}));
queue.close(); db.close(); process.exit(0);
