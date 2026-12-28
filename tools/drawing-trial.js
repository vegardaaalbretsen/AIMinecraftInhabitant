// What a character draws at the drawing table (mind/drawing.js), sheet by sheet: node tools/drawing-trial.js <life> [--data dir] ["a wish"]
// Without a wish it is the one of the plan it has now. Writes nothing into its life. It makes model calls.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { loadConfig, loadEnv, ROOT } from '../config/load.js';
import { ModelQueue } from '../mind/queue.js';
import { IdunTransport } from '../mind/idun.js';
import { EventLog } from '../mind/log.js';
import { loadCharacter } from '../mind/life.js';
import { parseAnswer } from '../mind/prompts.js';
import { draw, DRAWING_SCHEMA } from '../mind/drawing.js';
import { DESIGN_FORMAT } from '../body/inhabitant/build/design.js';
import { picture } from '../body/inhabitant/build/picture.js';
import { blockInfo } from '../body/inhabitant/build/info.js';

const args = process.argv.slice(2); const at = args.indexOf('--data'); const data = at < 0 ? path.join(ROOT, 'data') : args.splice(at, 2)[1]; const [life, own] = args;
loadEnv(process.env.ENV_FILE ?? path.join(ROOT, '.env')); const config = loadConfig(); const character = loadCharacter(config.lives[life].character); const m = JSON.parse(readFileSync(path.join(data, life, 'mind.json'), 'utf8'));
const log = new EventLog(':memory:', { lifeId: 'trial' }); const queue = new ModelQueue({ config, transport: new IdunTransport({ baseUrl: config.idun.base_url, apiKey: process.env[config.idun.key_env] }), log });
const wish = own ?? m.plan?.wish; if (!wish) throw new Error('Its plan has no wish; give one.');
const info = blockInfo(config.server.minecraft_version); const role = config.roles.strategist; let t = Date.now();
const r = await draw({ s: { name: character.name, sheet: character.sheet, knows: character.knows, dream: m.dream?.dream, goal: m.goal?.goal ?? '', wish, format: DESIGN_FORMAT, stores: `It carries: ${Object.entries(m.perception?.inventory ?? {}).map(([k, n]) => `${k} x${n}`).join(', ')}`, place: 'On level ground.' }, look: async (d) => picture(d, info),
  ask: async (messages) => parseAnswer((await queue.call('strategist', { messages, response_format: { type: 'json_schema', json_schema: { name: 'drawing', schema: DRAWING_SCHEMA } }, max_tokens: role.max_tokens, temperature: 0.8, reasoning_effort: role.reasoning_effort })).text),
  onSheet: (n, a, p) => { console.log(`\n--- sheet ${n}, ${Math.round((Date.now() - t) / 1000)} s`); t = Date.now(); for (const i of a?.ideas ?? []) console.log('  idea:', i); if (a?.seen) console.log('  sees:', a.seen); if (a) console.log('  puts down:', Object.keys(a.change ?? {}).join(', ') || 'nothing', a.more?.length ? `and ${a.more.length} details more` : ''); for (const q of p.questions ?? []) console.log('  !', q); if (p.shut) console.log('  ! nobody can get in'); } });
console.log(`\nWISH ${wish}\n`, r ? `${r.sheets} sheets. ${JSON.stringify(r.design).length} signs of JSON.\n${picture(r.design, info).picture}` : 'Nothing came of it.');
queue.close?.(); log.close(); process.exit(0);
