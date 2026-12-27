// Lets the Director choose in ten invented situations with two characters, without the game, so a person can read the
// choices side by side (prompt 03b): node tools/choose-test.js [times] [file]
// The situations are for people and never reach a living character. Tastes come from each character's own birth seed.
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { loadConfig, loadEnv, ROOT } from '../config/load.js';
import { EventLog } from '../mind/log.js';
import { ModelQueue } from '../mind/queue.js';
import { IdunTransport } from '../mind/idun.js';
import { Memory } from '../mind/memory.js';
import { birthSeed, metIn } from '../mind/impressions.js';
import { allNeeds, mood } from '../mind/feelings.js';
import { loadCharacter } from '../mind/life.js';
import { CHOICE_SCHEMA, choiceMessages, parseAnswer } from '../mind/prompts.js';

const [times = '3', file = path.join(ROOT, 'data', 'choices.json')] = process.argv.slice(2);
const near = (list) => Object.fromEntries(list.split(' ').map((n, i) => [n, { count: 3 + i, nearest: { x: 104 + i, y: 64, z: 100, distance: 4 + i } }]));
const creatures = (list) => (list ? list.split(' ') : []).map((n, i) => ({ name: n, kind: 'animal', x: 108 + i, y: 64, z: 103, distance: 8 + i, hostile: n === 'zombie' }));
const s = (title, biome, blocks, animals, inventory, more = {}) => ({ title, biome, blocks, animals, inventory, ...more });
const SITUATIONS = [
  s('first morning, empty hands', 'forest', 'grass_block oak_log birch_log dandelion', 'pig', {}, { day: 0, past: [] }),
  s('by a river with some stone', 'river', 'water sand clay gravel sugar_cane', 'salmon squid', { cobblestone: 40, stone_pickaxe: 1, bread: 5 }),
  s('rich after a mine', 'plains', 'grass_block stone poppy', 'cow horse', { iron_ingot: 34, gold_ingot: 9, diamond: 5, coal: 60, cooked_beef: 20, iron_pickaxe: 1 }),
  s('just died, lost everything', 'taiga', 'spruce_log snow fern', 'fox', {}, { past: [['death', { message: 'NAME was slain by Zombie' }]] }),
  s('desert at noon', 'desert', 'sand cactus sandstone dead_bush', 'rabbit camel', { oak_planks: 30, water_bucket: 1, apple: 6 }),
  s('rain in a mushroom land', 'mushroom_fields', 'mycelium red_mushroom brown_mushroom_block', 'mooshroom', { iron_axe: 1, oak_log: 12 }, { raining: true }),
  s('deep cave with lava', 'deep_dark', 'deepslate lava redstone_ore amethyst_block', 'bat', { torch: 30, iron_pickaxe: 1, cobbled_deepslate: 90, bread: 9 }),
  s('jungle, well stocked', 'jungle', 'jungle_log melon vine bamboo cocoa', 'parrot ocelot', { jungle_planks: 64, stone_axe: 1, cooked_chicken: 12, string: 8 }),
  s('alone for six days', 'cherry_grove', 'cherry_log pink_petals grass_block', 'bee sheep', { cobblestone: 64, oak_door: 1, bread: 14, shears: 1 }, { alone: 6 }),
  s('someone was just here', 'snowy_plains', 'snow_block ice spruce_log', 'polar_bear', { white_wool: 6, stick: 20, iron_ingot: 3, bread: 4 }, { past: [['received', { from: 'Visitor', item: 'bread', count: 4 }], ['person_met', { name: 'Visitor' }]] }),
];

const config = loadConfig(); loadEnv(process.env.ENV_FILE ?? path.join(ROOT, '.env'));
const calls = new EventLog(':memory:', { lifeId: 'choices' });
const queue = new ModelQueue({ config, transport: new IdunTransport({ baseUrl: config.idun.base_url, apiKey: process.env[config.idun.key_env] }), log: calls });

/** Everything the Director is told in one situation by one character. */
function inputOf(sit, c) {
  const day = sit.day ?? 8; let where = { mc_day: 0, mc_time: 0, dimension: 'overworld', x: 100, y: 64, z: 100 };
  const log = new EventLog(':memory:', { lifeId: 'x', where: () => where });
  const memory = new Memory({ log, seed: birthSeed(c.sheet), temper: c.temper });
  if (sit.alone) log.append({ source: 'mind', kind: 'person_met', details: { name: 'Visitor' } });
  where = { ...where, mc_day: day, mc_time: 1000 };
  const p = { where, health: 20, food: 17, is_day: true, raining: !!sit.raining, inventory: sit.inventory, empty_slots: 30, held: null, biome: sit.biome, blocks: near(sit.blocks), far: {}, entities: creatures(sit.animals), signs: [] };
  memory.meet(metIn(p));
  for (const [kind, d] of sit.past ?? [['project_finished', { project: 'the last piece of work', evidence: 'done' }]]) log.append({ source: 'body', kind, details: JSON.parse(JSON.stringify(d).replace('NAME', c.name)) });
  const { intensity, drives } = c.temper;
  return { name: c.name, sheet: c.sheet, trigger: day === 0 ? 'it has just been born into this world and holds no goal yet' : 'a new Minecraft day began, and it holds no goal at the moment', tastes: memory.tasteWords(metIn(p)), memories: [], goals: 'None yet.',
    needs: allNeeds(p, { log, drives }), mood: mood(log, where, { intensity, drives }), perception: p, home: null, deaths: [], recent: log.recent(20).filter((e) => e.kind !== 'first_impressions') };
}

const out = []; const t0 = Date.now(); const jobs = [];
for (const id of ['A', 'B']) { const c = loadCharacter(id); for (const sit of SITUATIONS) for (let i = 0; i < Number(times); i++) jobs.push({ id, c, sit, i }); }
let failed = 0;
const work = async () => {
  for (let j = jobs.shift(); j; j = jobs.shift()) {
    try {
      const res = await queue.call('director', { messages: choiceMessages(inputOf(j.sit, j.c)), response_format: { type: 'json_schema', json_schema: { name: 'choice', strict: true, schema: CHOICE_SCHEMA } },
        max_tokens: config.roles.director.max_tokens, temperature: 0.9, reasoning_effort: config.roles.director.reasoning_effort, seed: j.i + 1 });
      const a = parseAnswer(res.text); out.push({ who: j.c.name, situation: j.sit.title, i: j.i, goal: a.goal, reason: a.reason, gives_up: a.gives_up, lasts: a.lasts, wants: a.wants, willing: a.willing, considered: a.considered });
    } catch (e) { failed++; console.error(j.c.name, j.sit.title, String(e.message).slice(0, 200)); }
  }
};
await Promise.all(Array.from({ length: 5 }, work)); // the lives need the rest of the queue
writeFileSync(file, JSON.stringify(out, null, 2));
for (const sit of SITUATIONS) { console.log(`\n## ${sit.title}`); for (const x of out.filter((o) => o.situation === sit.title).sort((a, b) => a.who.localeCompare(b.who))) console.log(`- ${x.who} (${x.lasts}): ${x.goal}\n    because ${x.reason}\n    also thought of: ${(x.considered ?? []).join(' | ')}`); }
console.log(`\n${out.length} choices, ${failed} failed, ${Math.round((Date.now() - t0) / 1000)} s`);
queue.close(); process.exit(0);
