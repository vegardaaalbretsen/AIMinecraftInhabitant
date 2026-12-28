// What a character thinks, for the control board: every answer of every part of its mind, in words, newest first, and
// what it is choosing right now. It only reads: the log, and the file the mind keeps of how it stands.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/** The parts of the mind as a person reads them. A part that is not here is shown under its own name. */
export const PARTS = { director: 'Director', strategist: 'Strategist', planner: 'Planner', talker: 'Talker', night_shift: 'Night shift', build_critic: 'Build critic', eyes: 'Eyes' };
/** What happened between the thoughts: it is what the next thought answers to. */
const HAPPENED = ['action_result', 'death', 'reflex_started', 'heard', 'project_finished', 'project_stalled', 'goal_finished', 'goal_dropped', 'model_answer_invalid', 'mind_error', 'slept'];
const PAGE = 40;

const LABELS = { ideas: 'Ways it could be', seen: 'What it sees in its drawing', change: 'What it puts down', more: 'What it adds', wish: 'How it wishes it to be', how_to: 'Learned how', why: 'Why', reason: 'Why', options: 'What it could do', considered: 'What it might want', gives_up: 'What it gives up', then: 'Next, if this works out', if_not: 'If it does not work out', plan: 'The plan', road: 'The road',
  stands: 'How it stands', undoes: 'What keeps undoing its work', in_reach: 'Something larger within reach', serves: 'What it does for the dream', grows_from: 'Where it comes from', other_life: 'How it would live then', shows: 'What will show it', what_changed: 'What changed', if_so: 'Thought out beforehand', plan_problem: 'What is wrong with the plan', meanwhile: 'When the work has to wait',
  wants: 'Wants for later', other_goals: 'Other goals', requests: 'Requests', willing_why: 'How willing it is', old_goal_why: 'About the old goal', intends: 'Means to', learned: 'Learned', impossible: 'Cannot go on', step: 'Step', terms: 'Terms', promise: 'Promise' };
/** Fields the title says already, or that only the code needs. */
const QUIET = { drawing: ['anew', 'done'], dream: ['dream', 'keep_dream'], planner: ['skill', 'args_json'], ahead: ['skill', 'args_json'], favour: ['answer'], choice: ['goal', 'keep_goal', 'goal_id', 'lasts', 'old_goal', 'willing'], plan: ['keep_plan', 'keep_design', 'do_again'], strategy: ['keep_road', 'plan_fits'], talk: ['reply', 'event_ids', 'about'] };

const plain = (s) => String(s).replaceAll('_', ' ');
const list = (o) => Object.entries(o).filter(([, v]) => v !== null && v !== '').map(([k, v]) => (typeof v === 'object' ? `${plain(k)}: ${line(v)}` : `${plain(k)} ${v}`)).join(', ');
const args = (json) => { try { return typeof json === 'string' ? JSON.parse(json || '{}') : json ?? {}; } catch { return { args: json }; } };
/** An action in words: "quarry cobblestone, count 40". */
export function actionWords(skill, a) {
  const { block, item, animal, what: sought, ...rest } = args(a); const what = [block, item, animal, sought].filter((x) => typeof x === 'string').map(plain).join(' ');
  const more = 'x' in rest && 'z' in rest ? (({ x, y, z, ...r }) => [`at ${[x, y, z].filter((n) => n != null).join(' ')}`, list(r)].filter(Boolean).join(', '))(rest) : list(rest);
  return [[plain(skill), what].filter(Boolean).join(' '), more.length > 200 ? `${more.slice(0, 200)}…` : more].filter(Boolean).join(', ');
}
/** Anything a model may have written, on one line. */
function line(v) {
  if (v === null || v === undefined) return '';
  if (Array.isArray(v)) return v.map(line).filter(Boolean).join('; ');
  if (typeof v !== 'object') return String(v);
  if (v.skill && 'args_json' in v) return actionWords(v.skill, v.args_json);
  if (v.kind && 'radius' in v) { const { kind, ...rest } = v; return `${plain(kind)}${list(rest) ? ` (${list(rest)})` : ''}`; }
  if (v.when && v.then) return `When ${String(v.when).replace(/^when /i, '')}: ${v.then}`;
  const main = ['what', 'goal', 'text'].find((k) => typeof v[k] === 'string'); if (!main) return list(v);
  const { [main]: head, finish, days, opens, reason, ...rest } = v;
  return [`${head}${typeof days === 'number' ? ` (about ${days} ${days === 1 ? 'day' : 'days'})` : ''}`, opens && `Opens: ${opens}`, reason && `Because: ${reason}`, finish && `Done when: ${line(finish)}`, list(Array.isArray(days) ? { days, ...rest } : rest)].filter(Boolean).join('\n');
}
function title(kind, a) {
  if (kind === 'planner') return a.skill ? actionWords(a.skill, a.args_json) : 'Cannot go on with this';
  if (kind === 'ahead') return a.skill ? `Thinks ahead, after this: ${actionWords(a.skill, a.args_json)}` : 'Thinks ahead';
  if (kind === 'choice') return a.keep_goal ? 'Goes on with its goal' : `Wants: ${a.goal}`;
  if (kind === 'plan') return a.keep_plan ? 'Keeps the plan' : `Makes a plan of ${a.plan?.length ?? 0} parts`;
  if (kind === 'strategy') return `${a.keep_road ? 'Keeps to the road' : `Sees a road of ${a.road?.length ?? 0} stages`}${a.plan_fits === false ? ', but the plan does not hold' : ''}`;
  if (kind === 'dream') return a.keep_dream ? 'Keeps its dream' : `Dreams of: ${a.dream}`;
  if (kind === 'drawing') return a.done ? 'Is content with its drawing' : a.ideas?.length ? 'Sits down to draw' : 'Looks at its drawing and changes it';
  if (kind === 'favour') return `Answers a request: ${a.answer}`;
  if (kind === 'talk') return a.reply ? `Says: ${a.reply}` : 'Says nothing';
  if (kind === 'day') return 'Looks back on the day';
  return kind ? plain(kind) : 'Thinks';
}

/** One model answer in words. Whatever it holds is shown, also what a later version adds. @param {any} row */
export function thought(row) {
  let res = {}; try { res = JSON.parse(row.response ?? '{}') ?? {}; } catch { /* half an answer */ }
  let a = null; const said = String(res.text ?? '').replace(/^\s*```(json)?|```\s*$/g, '').trim(); try { a = JSON.parse(said); } catch { /* not JSON */ }
  const out = { id: `c${row.id}`, call: row.id, at: row.real_time, part: row.role, kind: row.half, ms: row.total_ms, title: '', sections: [], reasoning: String(res.reasoning ?? '').trim() };
  if (row.status !== 'ok') return { ...out, bad: true, title: 'No answer', sections: [{ label: 'What went wrong', text: String(row.error ?? row.status) }] };
  if (!a || typeof a !== 'object' || Array.isArray(a)) return { ...out, title: 'Thinks', sections: said ? [{ label: '', text: said }] : [] };
  const quiet = new Set(QUIET[row.half] ?? []);
  for (const [k, v] of Object.entries(a)) {
    if (quiet.has(k) || v === null || v === '' || (Array.isArray(v) && !v.length)) continue;
    const label = LABELS[k] ?? plain(k).replace(/^./, (c) => c.toUpperCase());
    out.sections.push(Array.isArray(v) ? { label, items: v.map(line) } : { label, text: line(v) });
  }
  const first = out.sections.findIndex((s) => s.label === 'Why'); if (first > 0) out.sections.unshift(...out.sections.splice(first, 1));
  return { ...out, title: title(row.half, a) };
}

function happened(e) {
  const d = JSON.parse(e.details); const t = { action_result: () => `${actionWords(d.skill, d.args)}: ${d.ok ? 'done' : `did not work (${plain(d.reason ?? 'unknown')})`}`, death: () => `Died: ${d.message ?? ''}`, reflex_started: () => `Reflex: ${plain(d.reflex ?? d.name ?? list(d))}${typeof d.health === 'number' ? `, at health ${Math.round(d.health)}` : ''}`,
    heard: () => `${d.from} says: ${d.text}`, project_finished: () => `Finished: ${d.project ?? ''}`, project_stalled: () => `Nothing came of it for ${d.minutes} minutes: ${d.project}`, goal_finished: () => `Reached its goal: ${d.goal}`, goal_dropped: () => `Gave up: ${d.goal}`,
    model_answer_invalid: () => `The ${PARTS[d.role] ?? d.role ?? 'model'}'s answer could not be used: ${d.problem ?? ''}`, mind_error: () => `Fault in the mind: ${String(d.message ?? '').split('\n')[0]}`, slept: () => 'Slept' }[e.kind]();
  const more = e.kind === 'action_result' ? [d.message, Object.keys(d.gained ?? {}).length && `Got: ${list(d.gained)}`].filter(Boolean).join('\n') : e.kind === 'project_finished' ? d.evidence : '';
  return { id: `e${e.id}`, at: e.real_time, part: 'happened', title: t, sections: more ? [{ label: '', text: String(more) }] : [], bad: d.ok === false || ['death', 'mind_error', 'model_answer_invalid', 'project_stalled'].includes(e.kind) };
}

const open = (life) => { const f = path.join(life.dataDir, 'life.db'); return existsSync(f) ? new DatabaseSync(f, { readOnly: true }) : null; };
const CALL = "id, real_time, role, status, total_ms, response, error, CASE WHEN json_valid(request) THEN json_extract(request, '$.response_format.json_schema.name') END half";

/** What it does at this moment, why, what else it weighed, and what stands behind it. */
function choosing(db, m) {
  if (!m) return null;
  const last = db.prepare("SELECT id, real_time, details FROM events WHERE kind = 'action_chosen' ORDER BY id DESC LIMIT 1").get(); let why = null; let options = []; let next = []; let chosen = null;
  if (last) {
    const d = JSON.parse(last.details); chosen = actionWords(d.skill, d.args); const base = d.follows ? db.prepare('SELECT id, real_time, details FROM events WHERE id = ?').get(d.follows) ?? last : last; why = JSON.parse(base.details).why ?? null;
    const asked = db.prepare(`SELECT ${CALL} FROM model_calls WHERE role = 'planner' AND status = 'ok' AND real_time <= ? ORDER BY id DESC LIMIT 8`).all(base.real_time).map((c) => { try { return ['planner', 'ahead'].includes(c.half) ? JSON.parse(JSON.parse(c.response).text) : null; } catch { return null; } });
    const a = asked.find((x) => x && x.skill === JSON.parse(base.details).skill);
    if (a) {
      options = (a.options ?? []).map(line); const took = db.prepare("SELECT count(*) n FROM events WHERE kind = 'action_chosen' AND id > ? AND json_extract(details, '$.follows') = ?").get(base.id, base.id).n;
      const then = a.then ?? []; const stop = then.findIndex((t) => t.skill === 'wait'); next = (stop < 0 ? then : then.slice(0, stop)).slice(took).map(line); // it never waits without having looked again
    }
  }
  const s = m.strategy; const at = s?.road?.findIndex((r) => !r.done) ?? -1;
  return { doing: m.action ? actionWords(m.action.skill, m.action.args) : null, chosen, why, options, next, step: m.step?.text ?? null, mode: m.mode ?? null, safe_since: m.safe_since ?? null,
    last: m.last_result ? { what: actionWords(m.last_result.skill, m.last_result.args), ok: !!m.last_result.ok, reason: plain(m.last_result.reason ?? '') } : null,
    places: (m.places ?? '').split('\n').map((l) => l.replace(/^- /, '')).filter(Boolean),
    dream: m.dream ? { text: m.dream.dream, why: m.dream.grows_from, life: m.dream.other_life } : null, goal: m.goal ? { text: m.goal.goal, why: m.goal.reason } : null, others: (m.goals ?? []).filter((g) => g.id !== m.goal?.id).map((g) => g.goal),
    plan: (m.plan?.parts ?? []).map((p, i) => ({ text: p.what, done: !!p.done, now: !p.done && m.project?.state === 'open' && m.project.part === i })), meanwhile: m.plan?.meanwhile?.what ?? null,
    road: s ? { stands: s.stands, undoes: s.undoes, reach: s.in_reach, ifs: (s.if_so ?? []).map(line), stages: s.road.map((r, i) => ({ text: r.what, opens: r.opens, days: r.days, done: !!r.done, now: i === at })) } : null,
    mood: m.mood ? { word: m.mood.word, why: m.mood.why ?? [] } : null, needs: Object.entries(m.needs ?? {}).map(([name, n]) => ({ name: plain(name), level: n.level, why: n.why })), updated_at: m.updated_at ?? null };
}

/**
 * The thoughts of one life, newest first, and what it is choosing now.
 * @param {{dataDir:string}} life @param {{before?:string|null, part?:string|null}} [o] before: only what is older than this moment; part: one part of the mind, or 'happened'
 */
export function thoughtsOf(life, { before = null, part = null } = {}) {
  let m = null; try { m = JSON.parse(readFileSync(path.join(life.dataDir, 'mind.json'), 'utf8')); } catch { /* not lived yet */ }
  const db = open(life); if (!db) return { now: null, list: [], more: false };
  try {
    const to = before ?? '9999'; const calls = part === 'happened' ? [] : db.prepare(`SELECT ${CALL} FROM model_calls WHERE role <> 'embedding' AND real_time < ? ${part ? 'AND role = ?' : ''} ORDER BY real_time DESC LIMIT ${PAGE}`).all(...[to, ...(part ? [part] : [])]);
    const events = part && part !== 'happened' ? [] : db.prepare(`SELECT id, real_time, kind, details FROM events WHERE kind IN (${HAPPENED.map(() => '?')}) AND real_time < ? ORDER BY id DESC LIMIT ${PAGE}`).all(...HAPPENED, to);
    const all = [...calls.map(thought), ...events.map(happened)].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
    return { now: before ? null : choosing(db, m), list: all.slice(0, PAGE), more: all.length >= PAGE };
  } finally { db.close(); }
}

/** One thought in full: everything it was told, and its answer as it came. */
export function thoughtInFull(life, id) {
  const db = open(life); if (!db) return null;
  try {
    const c = db.prepare('SELECT model, request, response FROM model_calls WHERE id = ?').get(id); if (!c) return null;
    let res = {}; try { res = JSON.parse(c.response ?? '{}'); } catch { /* half an answer */ }
    return { model: c.model, told: (JSON.parse(c.request).messages ?? []).map((x) => ({ role: x.role, text: typeof x.content === 'string' ? x.content : JSON.stringify(x.content) })), answer: String(res.text ?? '') };
  } finally { db.close(); }
}
