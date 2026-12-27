// The replay test (prompt 03c, the rules are in docs/REPLAY.md): do tastes and temperament cause what it chooses?
//   node tools/replay.js <life or copy of life.db> <character> <other character> [decisions] [times] [parallel]
// It reads the life and never writes to it. Answers go to data/replay/<life>.jsonl as they come, so it can be stopped
// and started again; what is there is not asked again. Add the word "report" last to only read what is there.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { loadConfig, lifeConfig, loadEnv, ROOT } from '../config/load.js';
import { EventLog } from '../mind/log.js';
import { ModelQueue } from '../mind/queue.js';
import { IdunTransport } from '../mind/idun.js';
import { loadCharacter } from '../mind/life.js';
import { CHOICE_SCHEMA, choiceMessages, parseAnswer } from '../mind/prompts.js';

const plain = (t) => t.split(':').at(-1).replace(/_/g, ' ');
/** Whether a text names a thing, in the game's spelling or in words, one or many. */
export const names = (text, thing) => new RegExp(`(^|[^a-z])${plain(thing).replace(/ /g, '[ _]')}(s|es)?([^a-z]|$)`, 'i').test(String(text ?? ''));

/** The taste to take away: see docs/REPLAY.md. */
export function tasteOf(input, chosen) {
  const strength = (t) => ['strongly', 'clearly', 'a little', 'faintly'].findIndex((w) => t.text.startsWith(w));
  const all = [...(input.tastes ?? [])].sort((a, b) => strength(a) - strength(b));
  return (all.find((t) => names(`${chosen.goal} ${chosen.reason}`, t.thing)) ?? all[0])?.thing ?? null;
}

const sentences = (text, thing) => String(text).split(/(?<=[.!?])\s+|\n/).filter((s) => !names(s, thing)).join(' ');
/** The same input without one taste, wherever it shows. */
export function withoutTaste(input, thing) {
  const THOUGHTS = /^(goal|plan|project|director|willingness|taste|mind)_/;
  return { ...input,
    tastes: input.tastes.filter((t) => t.thing !== thing),
    memories: (input.memories ?? []).filter((m) => !names(m.text, thing)),
    diary: input.diary && sentences(input.diary, thing), self: input.self && sentences(input.self, thing),
    goals: input.goals.split('\n').map((l) => (/^\s*Reason:/.test(l) ? `  Reason: ${sentences(l.replace(/^\s*Reason:\s*/, ''), thing) || 'not told'}` : l)).join('\n'),
    mood: input.mood && { ...input.mood, why: input.mood.why.filter((w) => !names(w, thing)) },
    recent: input.recent.filter((e) => !(THOUGHTS.test(e.kind) && names(JSON.stringify(e.details), thing))),
  };
}
/** The same input with the other character's sheet under this one's name. */
export const withSheet = (input, other) => ({ ...input, sheet: other.sheet.replaceAll(other.name, input.name) });

/** Share of matches and its difference between versions, with an interval from drawing decisions and replays again. */
export function effect(decisions, a, b, random = Math.random, rounds = 5000) {
  const mean = (l) => l.reduce((s, v) => s + v, 0) / l.length; const pick = (l) => l.map(() => l[Math.floor(random() * l.length)]);
  const usable = decisions.filter((d) => d[a]?.length && d[b]?.length);
  if (!usable.length) return null;
  const share = (k) => mean(usable.map((d) => mean(d[k])));
  const drawn = Array.from({ length: rounds }, () => mean(pick(usable).map((d) => mean(pick(d[a])) - mean(pick(d[b]))))).sort((x, y) => x - y);
  return { decisions: usable.length, [a]: share(a), [b]: share(b), effect: share(a) - share(b), low: drawn[Math.floor(rounds * 0.025)], high: drawn[Math.floor(rounds * 0.975)] };
}

const MATCH = `Two goals of a character in a Minecraft world are given, each with its reason. Decide whether they match. They match only if both hold:
- the same thing: what would be there, or have happened, when both are reached is the same. Amounts, places and wording do not matter.
- the same kind of reason: both come from liking or disliking something, or both from a need, or both from something that happened, or both from its nature or towards somebody.
Answer with JSON only: {"why", "same_thing", "same_kind_of_reason"}.`;
const MATCH_SCHEMA = { type: 'object', additionalProperties: false, required: ['why', 'same_thing', 'same_kind_of_reason'], properties: { why: { type: 'string' }, same_thing: { type: 'boolean' }, same_kind_of_reason: { type: 'boolean' } } };

async function main() {
  const args = process.argv.slice(2); const only = args.at(-1) === 'report' && args.pop();
  const [life, own, other, decisions = '5', times = '10', parallel = '4'] = args;
  if (!other) { console.log('node tools/replay.js <life or copy> <character> <other character> [decisions] [times] [parallel] [report]'); process.exit(1); }
  const config = loadConfig(); const file = existsSync(life) ? path.resolve(life) : path.join(lifeConfig(config, life).dataDir, 'life.db');
  const db = new DatabaseSync(file, { readOnly: true }); const b = loadCharacter(other);
  const dir = path.join(ROOT, 'data', 'replay'); mkdirSync(dir, { recursive: true }); const store = path.join(dir, `${path.basename(life).replace(/\W+/g, '_')}.jsonl`);
  const have = new Map(existsSync(store) ? readFileSync(store, 'utf8').split('\n').filter(Boolean).map((l) => { const r = JSON.parse(l); return [r.key, r]; }) : []);

  // the decisions: spread evenly over the life, only those that led to a goal and had a taste to take away
  const chosenBy = db.prepare("SELECT kind, details FROM events WHERE cause_id = ? AND kind IN ('goal_set', 'goal_resumed', 'goal_kept') ORDER BY id LIMIT 1");
  const goalText = db.prepare('SELECT details FROM events WHERE id = ?');
  const all = db.prepare("SELECT id, details, cause_id FROM events WHERE kind = 'choice_input' ORDER BY id").all().map((r) => {
    const e = chosenBy.get(r.cause_id); if (!e) return null;
    const d = JSON.parse(e.details); const goal = d.goal ?? JSON.parse(goalText.get(d.goal_id).details).goal; const input = JSON.parse(r.details);
    return { id: r.id, input, kind: e.kind, chosen: { goal, reason: d.reason }, taste: tasteOf(input, { goal, reason: d.reason }) };
  }).filter((d) => d?.taste);
  const n = Math.min(Number(decisions), all.length); const chosen = Array.from({ length: n }, (_, i) => all[Math.floor((i + 0.5) * all.length / n)]);
  console.log(`${all.length} decisions in the log with a taste in them; ${n} are replayed, ${times} times in 3 versions: ${n * 3 * times} choices and as many comparisons at most`);

  const jobs = [];
  for (const d of chosen) for (const v of ['own', 'no_taste', 'other_sheet']) for (let i = 0; i < Number(times); i++) if (!have.has(`${d.id}|${v}|${i}`)) jobs.push({ d, v, i, key: `${d.id}|${v}|${i}` });
  if (!only && jobs.length) {
    loadEnv(process.env.ENV_FILE ?? path.join(ROOT, '.env')); const log = new EventLog(path.join(dir, 'calls.db'), { lifeId: 'replay' });
    const queue = new ModelQueue({ config, transport: new IdunTransport({ baseUrl: config.idun.base_url, apiKey: process.env[config.idun.key_env] }), log });
    const ask = async (role, name, schema, messages, more) => parseAnswer((await queue.call(role, { messages, response_format: { type: 'json_schema', json_schema: { name, strict: true, schema } }, max_tokens: config.roles[role].max_tokens, ...more })).text);
    const t0 = Date.now(); let failed = 0;
    // in turn over the versions, so that stopping early leaves them equally far
    jobs.sort((x, y) => x.i - y.i);
    await Promise.all(Array.from({ length: Number(parallel) }, async () => {
      for (let j = jobs.shift(); j; j = jobs.shift()) {
        try {
          const input = j.v === 'own' ? j.d.input : j.v === 'no_taste' ? withoutTaste(j.d.input, j.d.taste) : withSheet(j.d.input, b);
          const a = await ask('replay', 'choice', CHOICE_SCHEMA, choiceMessages(input), { temperature: 0.9, seed: j.i + 1, reasoning_effort: config.roles.replay.reasoning_effort });
          const m = await ask('matcher', 'match', MATCH_SCHEMA, [{ role: 'system', content: MATCH }, { role: 'user', content: `First goal: ${j.d.chosen.goal}\nIts reason: ${j.d.chosen.reason}\n\nSecond goal: ${a.goal}\nIts reason: ${a.reason}` }], { temperature: 0 });
          const r = { key: j.key, decision: j.d.id, version: j.v, i: j.i, taste: j.d.taste, goal: a.goal, reason: a.reason, same_thing: m.same_thing, same_reason: m.same_kind_of_reason, match: m.same_thing && m.same_kind_of_reason, why: m.why };
          appendFileSync(store, `${JSON.stringify(r)}\n`); have.set(r.key, r);
        } catch (e) { failed++; console.error(j.key, String(e.message).slice(0, 160)); }
      }
    }));
    console.log(`asked for ${Math.round((Date.now() - t0) / 1000)} s, ${failed} failed`); queue.close(); log.close();
  }

  const rows = [...have.values()]; const per = [];
  for (const d of chosen) {
    const of = (v) => rows.filter((r) => r.decision === d.id && r.version === v).map((r) => (r.match ? 1 : 0)); const thing = (v) => rows.filter((r) => r.decision === d.id && r.version === v).map((r) => (r.same_thing ? 1 : 0));
    const x = { own: of('own'), no_taste: of('no_taste'), other_sheet: of('other_sheet'), t_own: thing('own'), t_no_taste: thing('no_taste'), t_other_sheet: thing('other_sheet') }; per.push(x);
    const pct = (l) => (l.length ? `${l.reduce((s, v) => s + v, 0)}/${l.length}` : '-');
    console.log(`\n#${d.id} (${d.kind}) chose: ${d.chosen.goal.slice(0, 160)}\n  taste removed: ${d.taste}; matches own ${pct(x.own)}, no taste ${pct(x.no_taste)}, other sheet ${pct(x.other_sheet)}; same thing only ${pct(x.t_own)}, ${pct(x.t_no_taste)}, ${pct(x.t_other_sheet)}`);
  }
  const say = (title, e, a, v) => console.log(!e ? `${title}: nothing to compare` : `${title}: own ${(e[a] * 100).toFixed(0)}%, changed ${(e[v] * 100).toFixed(0)}%, effect ${(e.effect * 100).toFixed(0)} points (95% interval ${(e.low * 100).toFixed(0)} to ${(e.high * 100).toFixed(0)}): ${e.low > 0 ? 'CLEAR' : 'UNCLEAR'}`);
  console.log(''); say('Taste test', effect(per, 'own', 'no_taste'), 'own', 'no_taste'); say('Sheet swap', effect(per, 'own', 'other_sheet'), 'own', 'other_sheet');
  say('Taste test, same thing only', effect(per, 't_own', 't_no_taste'), 't_own', 't_no_taste'); say('Sheet swap, same thing only', effect(per, 't_own', 't_other_sheet'), 't_own', 't_other_sheet');
  // for a person to check: 30 judgements without the version, spread over all
  const byId = new Map(chosen.map((d) => [d.id, d])); const sorted = rows.filter((r) => byId.has(r.decision)).sort((x, y) => (x.key < y.key ? -1 : 1)); const some = sorted.filter((_, i) => i % Math.max(1, Math.floor(sorted.length / 30)) === 0).slice(0, 30);
  const check = path.join(dir, `${path.basename(store, '.jsonl')}-check.md`);
  writeFileSync(check, `# Do these match?\n\nThe rule is in docs/REPLAY.md. Write yes or no after "You".\n\n${some.map((r, i) => `${i + 1}. A: ${byId.get(r.decision).chosen.goal}\n   because ${byId.get(r.decision).chosen.reason}\n\n   B: ${r.goal}\n   because ${r.reason}\n\n   Model: ${r.match ? 'yes' : 'no'} (${r.why})\n   You:\n`).join('\n')}`);
  console.log(`\n30 judgements to check by hand: ${check}`); db.close(); process.exit(0);
}
if (process.argv[1]?.endsWith('replay.js')) await main();
