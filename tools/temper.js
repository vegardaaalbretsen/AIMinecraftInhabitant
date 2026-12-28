// Reads a character's temperament from its sheet, once: node tools/temper.js <character>
// Two numbers and the reason for each go to characters/<character>.temper.json, for a person to read and correct.
// They say how it feels about new things in general, never about any one thing. An existing file is never replaced:
// changing it would change what the character feels at first sight in the middle of its life.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { loadConfig, loadEnv, ROOT } from '../config/load.js';
import { ModelQueue } from '../mind/queue.js';
import { IdunTransport } from '../mind/idun.js';
import { EventLog } from '../mind/log.js';
import { loadCharacter } from '../mind/life.js';
import { temperOf } from '../mind/impressions.js';
import { DRIVES, drivesOf } from '../mind/feelings.js';
import { parseAnswer } from '../mind/prompts.js';

const id = process.argv[2]; const character = loadCharacter(id);
const file = path.join(ROOT, 'characters', `${id}.temper.json`);
const before = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
if (before?.drives) { console.log(`${file} exists already; it is left as it is`); process.exit(0); }
const config = loadConfig(); loadEnv(process.env.ENV_FILE ?? path.join(ROOT, '.env'));
const log = new EventLog(':memory:', { lifeId: 'temper' });
const queue = new ModelQueue({ config, transport: new IdunTransport({ baseUrl: config.idun.base_url, apiKey: process.env[config.idun.key_env] }), log });
const properties = { intensity: { type: 'number' }, intensity_why: { type: 'string' }, warmth: { type: 'number' }, warmth_why: { type: 'string' }, ...Object.fromEntries(DRIVES.flatMap((k) => [[k, { type: 'number' }], [`${k}_why`, { type: 'string' }]])) };
const res = await queue.call('director', { max_tokens: 16000, temperature: 0, response_format: { type: 'json_schema', json_schema: { name: 'temper', strict: true, schema: { type: 'object', additionalProperties: false, required: Object.keys(properties), properties } } }, messages: [
  { role: 'system', content: 'You read a character sheet and judge two things about the temperament it describes. intensity, from 0.5 to 1.5: how strongly this character feels about anything new it meets; 1 is ordinary. warmth, from -1 to 1: how readily it takes to what is new; 0 is ordinary. Then judge eight drives, each from 0.3 to 1.7, where 1 is ordinary: supplies, how much it minds owning little; curiosity, how soon it longs for something new; pride, how much it needs to have finished something; company, how soon it misses others; comfort, how much it minds a poor, dark or wet place to stay; attachment, how strongly it is bound to its own place and to what it has made; fear, how strongly and how long what has hurt it frightens it; beauty, how much it minds how things and the land about it look. Judge the temperament as a whole and name no particular thing it would like or dislike. Give one short reason for each, from the sheet. Answer with JSON only.' },
  { role: 'user', content: character.sheet.trim() }] });
const a = parseAnswer(res.text);
writeFileSync(file, `${JSON.stringify({ ...(before ?? { ...temperOf(a), intensity_why: a.intensity_why, warmth_why: a.warmth_why }), drives: drivesOf(a), drives_why: Object.fromEntries(DRIVES.map((k) => [k, a[`${k}_why`]])) }, null, 2)}\n`);
console.log(id, character.name, a); queue.close(); log.close(); process.exit(0);
