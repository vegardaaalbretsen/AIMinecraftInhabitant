// npm run measure            — asks IDUN which models exist and prints how many calls a measurement would make.
// npm run measure -- --yes   — makes those calls and writes the results to docs/measurements/.
//
// For every candidate chat model: time to first token, total time, and how often it returns valid structured
// output, once one call at a time and once with `parallel` calls at the same time. Calls go through the one
// model queue (rule 8), with retries off so failures are counted as they happen, and are logged in full in
// data/_measure/life.db.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT, loadConfig, loadEnv } from '../config/load.js';
import { IdunTransport } from '../mind/idun.js';
import { ModelQueue } from '../mind/queue.js';
import { EventLog } from '../mind/log.js';

// A neutral task: turn a description of the body's state into JSON. It mentions no goal or wish.
// Every call gets its own random state, so no answer can come from a cache of an identical request.
const MOBS = ['zombie', 'skeleton', 'spider', 'creeper'];
const ITEMS = ['bread', 'stone_axe', 'cobblestone', 'oak_log', 'torch', 'apple', 'coal'];
const r = (n) => Math.floor(Math.random() * n);
export function makeTask() {
  const health = 1 + r(20), food = r(21), hour = r(24), minute = r(60);
  const is_night = hour >= 19 || hour < 6;
  const threats = Array.from({ length: r(4) }, () => ({ kind: MOBS[r(MOBS.length)], distance: 2 + r(40) }));
  const inventory = [...ITEMS].sort(() => Math.random() - 0.5).slice(0, 1 + r(4)).map((item) => ({ item, count: 1 + r(64) }));
  const text = `Health ${health} of 20. Food ${food} of 20. It is ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')} in the game, ${is_night ? 'night' : 'day'}. `
    + (threats.length ? `Hostile mobs nearby: ${threats.map((t) => `a ${t.kind} ${t.distance} blocks away`).join(', ')}. ` : 'No hostile mobs nearby. ')
    + `The inventory holds ${inventory.map((i) => `${i.count} ${i.item}`).join(', ')}. Standing at x ${r(2000) - 1000}, y ${50 + r(40)}, z ${r(2000) - 1000}.`;
  return { text, expected: { health, food, is_night, threats: threats.length, inventory: inventory.length } };
}
export const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['health', 'food', 'is_night', 'threats', 'inventory'],
  properties: {
    health: { type: 'integer' },
    food: { type: 'integer' },
    is_night: { type: 'boolean' },
    threats: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['kind', 'distance'], properties: { kind: { type: 'string' }, distance: { type: 'integer' } } } },
    inventory: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['item', 'count'], properties: { item: { type: 'string' }, count: { type: 'integer' } } } },
  },
};

export function request(maxTokens, task = makeTask()) {
  return {
    messages: [
      { role: 'system', content: 'You convert descriptions of a Minecraft player\'s state into JSON that matches the given schema. Answer with the JSON only.' },
      { role: 'user', content: `${task.text}\n\nSchema: ${JSON.stringify(SCHEMA)}` },
    ],
    response_format: { type: 'json_schema', json_schema: { name: 'state', strict: true, schema: SCHEMA } },
    max_tokens: maxTokens,
    temperature: 0,
  };
}

/** Whether a reply is valid structured output with the right facts in it. */
export function validAnswer(text, EXPECTED) {
  let j;
  try { j = JSON.parse(String(text).trim().replace(/^```(?:json)?\s*|\s*```$/g, '')); } catch { return false; }
  return j && j.health === EXPECTED.health && j.food === EXPECTED.food && j.is_night === EXPECTED.is_night
    && Array.isArray(j.threats) && j.threats.length === EXPECTED.threats
    && Array.isArray(j.inventory) && j.inventory.length === EXPECTED.inventory
    && j.threats.every((t) => typeof t.kind === 'string' && Number.isInteger(t.distance))
    && j.inventory.every((i) => typeof i.item === 'string' && Number.isInteger(i.count));
}

const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); };
const p90 = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.ceil(s.length * 0.9) - 1)]; };

async function main() {
  const yes = process.argv.includes('--yes');
  const config = loadConfig();
  const m = config.measure;
  loadEnv();
  const transport = new IdunTransport({ baseUrl: config.idun.base_url, apiKey: process.env[config.idun.key_env] });

  let offered;
  try {
    offered = (await transport.listModels()).map((x) => x.id).sort();
  } catch (e) {
    console.error(`Could not reach ${config.idun.base_url}: ${e.cause?.code ?? e.message}. Is the NTNU VPN connected?`);
    process.exit(1);
  }
  console.log(`IDUN offers ${offered.length} model(s):\n  ${offered.join('\n  ')}`);

  const chat = [];
  for (const c of m.candidates) {
    if (offered.includes(c)) chat.push(c); else console.log(`Not offered, skipped: ${c}`);
    if (m.also_measure_instant_variants) for (const o of offered) if (o !== c && o.startsWith(c) && /instant/i.test(o)) chat.push(o);
  }
  const embed = m.embedding_candidates.filter((c) => offered.includes(c));
  const perModel = m.rounds_single + m.rounds_parallel * m.parallel;
  const total = (chat.length + embed.length) * perModel;
  console.log(`\nWill measure ${chat.length} chat model(s): ${chat.join(', ')}`);
  console.log(`and ${embed.length} embedding model(s): ${embed.join(', ')}`);
  console.log(`Each: ${m.rounds_single} calls one at a time, then ${m.rounds_parallel} rounds of ${m.parallel} at once = ${perModel} calls.`);
  console.log(`Total: ${total} model calls (plus the one model list request already made).`);
  if (!yes) { console.log('\nNothing measured. Run `npm run measure -- --yes` to make these calls.'); return; }

  const log = new EventLog(path.join(ROOT, 'data', '_measure', 'life.db'), { lifeId: '_measure' });
  const qconfig = { ...config, queue: { ...config.queue, retry_delays_ms: [], unavailable_after_failures: 1e9 } };
  const queue = new ModelQueue({ config: qconfig, transport, log });

  const one = async (model, kind) => {
    const t0 = Date.now();
    try {
      if (kind === 'embed') {
        const res = await queue.call('measure', { input: [makeTask().text] }, { kind: 'embed', model });
        return { ok: true, valid: res.dimensions > 0, first: null, total: res.total_ms };
      }
      const task = makeTask();
      const res = await queue.call('measure', request(m.max_tokens ?? 4000, task), { model });
      return { ok: true, valid: validAnswer(res.text, task.expected), first: res.first_token_ms, firstAnswer: res.first_answer_ms, total: res.total_ms, reasoningChars: res.reasoning?.length ?? 0, tokens: res.usage?.completion_tokens ?? null };
    } catch (e) {
      return { ok: false, valid: false, error: String(e.message ?? e).slice(0, 200), total: Date.now() - t0 };
    }
  };

  const results = [];
  for (const [model, kind] of [...chat.map((c) => [c, 'chat']), ...embed.map((c) => [c, 'embed'])]) {
    console.log(`\nMeasuring ${model} ...`);
    const single = [];
    for (let i = 0; i < m.rounds_single; i++) { single.push(await one(model, kind)); process.stdout.write('.'); }
    const parallel = [];
    for (let i = 0; i < m.rounds_parallel; i++) { parallel.push(...await Promise.all(Array.from({ length: m.parallel }, () => one(model, kind)))); process.stdout.write('*'); }
    const sum = (rs) => {
      const ok = rs.filter((r) => r.ok);
      return {
        calls: rs.length, errors: rs.length - ok.length, valid: rs.filter((r) => r.valid).length,
        first_median_ms: median(ok.map((r) => r.first).filter((x) => x != null)),
        answer_median_ms: median(ok.map((r) => r.firstAnswer).filter((x) => x != null)),
        total_median_ms: median(ok.map((r) => r.total)), total_p90_ms: p90(ok.map((r) => r.total)),
        reasoning_chars_median: median(ok.map((r) => r.reasoningChars ?? 0)),
        errors_seen: [...new Set(rs.filter((r) => !r.ok).map((r) => r.error))].slice(0, 3),
      };
    };
    results.push({ model, kind, single: sum(single), parallel: sum(parallel) });
    console.log(`\n  one at a time: ${JSON.stringify(results.at(-1).single)}\n  ${m.parallel} at once:   ${JSON.stringify(results.at(-1).parallel)}`);
  }
  queue.close();
  log.close();

  const date = new Date().toISOString().slice(0, 10);
  const dir = path.join(ROOT, 'docs', 'measurements');
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, `${date}-models.json`), JSON.stringify({ date: new Date().toISOString(), offered, config: m, results }, null, 2));
  const s = (v) => (v == null ? '–' : (v / 1000).toFixed(1));
  const lines = [
    `# Model measurements, ${date}`, '',
    `Endpoint ${config.idun.base_url}. Task: turn a short, randomly generated game state into JSON with a strict schema (temperature 0). Every call has a different state, so no answer can come from a cache.`,
    `Each model: ${m.rounds_single} calls one at a time, then ${m.rounds_parallel} rounds of ${m.parallel} calls at once. Retries off. Times in seconds.`,
    '"First token" counts reasoning tokens too; "first answer" is the first token of the visible answer.', '',
    '| Model | Mode | Valid | Errors | First token (median) | First answer (median) | Total (median) | Total (p90) | Reasoning chars (median) |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  ];
  for (const r of results) for (const [mode, x] of [['1 at a time', r.single], [`${m.parallel} at once`, r.parallel]]) {
    lines.push(`| ${r.model} | ${mode} | ${x.valid}/${x.calls} | ${x.errors} | ${s(x.first_median_ms)} | ${s(x.answer_median_ms)} | ${s(x.total_median_ms)} | ${s(x.total_p90_ms)} | ${x.reasoning_chars_median ?? '–'} |`);
  }
  lines.push('', '## Models IDUN offered', '', ...offered.map((o) => `- ${o}`), '', '## Recommendation', '', '(Written after reading the numbers.)', '');
  writeFileSync(path.join(dir, `${date}-models.md`), lines.join('\n'));
  console.log(`\nWrote docs/measurements/${date}-models.md and .json`);
}

if (process.argv[1]?.endsWith('measure.js')) await main();
