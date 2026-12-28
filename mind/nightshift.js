// The night shift. From dusk on, a large model reads the day, writes the diary and notes what the day taught. It runs in
// the background and never holds up the body. The model only proposes: every line must name the events it rests on, and
// code checks each against the log. A line that does not hold is left out and the reason is logged.
//
// Rule 1: the prompts here say nothing about what to like, want or do.
import { readFileSync } from 'node:fs';
import { parseAnswer } from './prompts.js';
import { LIVED, TALK, mentions } from './memory.js';
import { inWords } from './impressions.js';

export const DUSK = 12000;
const CHAPTER_DAYS = 7;
const CREATURES = JSON.parse(readFileSync(new URL('./things.json', import.meta.url), 'utf8')).creature;
const SHOWN = new Set([...LIVED, ...TALK, 'goal_set', 'project_set', 'project_failed', 'taste_changed', 'person_met']);

/** What the program did to an action, not what happened in its life: a lost connection, a restart. */
const NOT_LIVED = new Set(['body_gone', 'stopped', 'replaced', 'error']);

const line = { type: 'object', additionalProperties: false, required: ['text', 'event_ids'], properties: { text: { type: 'string' }, event_ids: { type: 'array', items: { type: 'integer' } } } };
const obj = (properties) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
const list = (items) => ({ type: 'array', items });
export const DAY_SCHEMA = obj({
  diary: list(line),
  episodes: list(obj({ text: { type: 'string' }, importance: { type: 'number' }, event_ids: { type: 'array', items: { type: 'integer' } } })),
  insights: list(line),
  taste_changes: list(obj({ thing: { type: 'string' }, change: { type: 'number' }, why: { type: 'string' }, event_ids: { type: 'array', items: { type: 'integer' } } })),
  self: list(line),
});
export const CHAPTER_SCHEMA = obj({ lines: list(obj({ text: { type: 'string' }, days: { type: 'array', items: { type: 'integer' } } })) });

/** What an action was asked for is not what came of it: with something gained, the number asked for goes. */
const outcome = (d) => (d?.args?.count != null && Object.keys(d.gained ?? {}).length ? { ...d, args: { ...d.args, count: undefined } } : d);

/** One event as a line the model reads and a person can check. */
export function eventLine(e) {
  const d = { ...outcome(e.details) };
  if (typeof d.message === 'string') d.message = d.message.replace(/\s+/g, ' ').slice(-160);
  for (const k of ['ms', 'near', 'felt', 'details', 'finish', 'goal_id', 'missing', 'event_ids', 'to_whom', 'withheld', 'private', 'about', 'first', 'due']) delete d[k];
  for (const k of ['gained', 'lost']) if (d[k] && !Object.keys(d[k]).length) delete d[k];
  const s = JSON.stringify(d);
  const kind = /^(goal|project)_set$/.test(e.kind) ? `${e.kind} (A PLAN, NOT DONE)` : e.kind;
  return `#${e.id} day ${e.mc_day} time ${e.mc_time}${e.x == null ? '' : ` at ${Math.round(e.x)} ${Math.round(e.y)} ${Math.round(e.z)}`}: ${kind} ${s.length > 420 ? `${s.slice(0, 420)}...` : s}`;
}

/** A line without the event ids a model sometimes repeats in the text: they stand beside it already. */
export const withoutIds = (text, ids = []) => String(text ?? '').replace(/\s*[([]\s*#\d+(?:[\s,;]+(?:and\s+)?#?\d+)*\s*[)\]]/g, '').replace(/(?:[\s,;]*#\d+)+\s*$/, '')
  .replace(/\s*[([]([\d\s,;]+)[)\]]\s*$/, (all, list) => (list.match(/\d+/g)?.every((n) => ids.includes(Number(n))) ? '' : all)).trim();

/** The events a line names. A model sometimes writes them into the text and leaves their own field empty. */
export const idsOf = (l) => (l.event_ids?.length ? l.event_ids : [...String(l.text ?? '').matchAll(/#(\d+)/g)].map((m) => Number(m[1])));

/** Why a line does not hold against the events it names, or null when it does. */
export function checkLine({ text, event_ids: ids }, shown) {
  if (!String(text ?? '').trim()) return 'it is empty';
  if (!Array.isArray(ids) || !ids.length) return 'it names no events';
  const events = ids.map((id) => shown.get(id));
  const missing = ids.find((id) => !shown.has(id));
  if (missing !== undefined) return `event ${missing} is not among the events it was shown`;
  // numbers must come from those events: a count or a place is never made up or rounded
  const numbers = new Set();
  for (const e of events) {
    for (const m of JSON.stringify([e.mc_day, e.mc_time, e.x, e.y, e.z, outcome(e.details)]).matchAll(/-?\d+(\.\d+)?/g)) { numbers.add(Number(m[0])); numbers.add(Math.round(Number(m[0])) || 0); }
  }
  numbers.add(events.length);
  // adding up is no invention: what the named events gave or cost in all, thing by thing
  for (const way of ['gained', 'lost']) {
    const sum = {};
    for (const e of new Set(events)) for (const [k, v] of Object.entries(e.details?.[way] ?? {})) sum[k] = (sum[k] ?? 0) + v;
    for (const v of Object.values(sum)) numbers.add(v);
  }
  for (const m of text.matchAll(/(?<![\w.])(?:(?<!\w)-)?\d+(\.\d+)?/g)) if (!numbers.has(Number(m[0]))) return `the number ${m[0]} is not in those events`;
  // and so must the creatures it speaks of
  const all = { events: events.map(({ kind, details }) => ({ kind, ...details, reason: undefined, why: undefined, said: `${details.message ?? ''}` })) };
  for (const c of CREATURES) {
    const name = c.replace(/_/g, ' ');
    if (new RegExp(`\\b${name}s?\\b`, 'i').test(text) && !mentions(all, c) && !new RegExp(name, 'i').test(events.map((e) => JSON.stringify(e.details)).join(' '))) return `there is no ${name} in those events`;
  }
  return null;
}

export class NightShift {
  /** @param {{memory:import('./memory.js').Memory, queue:any, character:{name:string, sheet:string}, retryMs?:number}} o */
  constructor({ memory, queue, character, retryMs = 300_000 }) {
    Object.assign(this, { memory, log: memory.log, db: memory.db, queue, character, retryMs });
    this.working = null; this.notBefore = 0;
  }

  /** Called with the game time, often. Starts the work when it is dusk or a day has gone by unwritten. */
  tick(where, now = Date.now()) {
    if (where?.mc_day == null || this.working || now < this.notBefore) return null;
    const day = this.nextDay(where.mc_day, where.mc_time);
    if (day == null) return null;
    this.working = this.writeDay(day).then(() => this.writeChapter())
      .catch((e) => { this.notBefore = Date.now() + this.retryMs; if (e?.name !== 'ModelsUnavailableError') this.log.append({ source: 'mind', kind: 'mind_error', details: { where: 'night_shift', message: String(e?.stack ?? e).slice(0, 1000) } }); })
      .finally(() => { this.working = null; });
    return this.working;
  }

  /** The first day not written yet, in the order it was lived, or null. Today counts from dusk on. */
  nextDay(today, time) {
    const upto = this.db.prepare('SELECT MAX(to_event) n, MAX(mc_day) d FROM diary').get();
    const day = this.db.prepare(`SELECT mc_day d FROM events WHERE id > ? AND mc_day > ? AND kind IN (${[...LIVED].map(() => '?').join(',')}) ORDER BY id LIMIT 1`).get(upto.n ?? 0, upto.d ?? -1, ...LIVED)?.d;
    return day == null || day > today || (day === today && time < DUSK) ? null : day;
  }

  async writeDay(day) {
    const from = (this.db.prepare('SELECT MAX(to_event) n FROM diary').get().n ?? 0) + 1;
    // up to the first event of a later day: records without a day, such as a restart, must not carry it past that
    const later = this.db.prepare('SELECT MIN(id) n FROM events WHERE id >= ? AND mc_day > ?').get(from, day).n ?? Number.MAX_SAFE_INTEGER;
    const events = this.db.prepare('SELECT id FROM events WHERE id >= ? AND id < ? ORDER BY id').all(from, later).map((r) => this.memory.event(r.id));
    const shown = new Map(events.filter((e) => e.mc_day != null && SHOWN.has(e.kind) && !NOT_LIVED.has(e.details?.reason)).map((e) => [e.id, e]));
    const to = events.at(-1).id;
    const cause = [...shown.keys()].at(-1);
    const answer = await this.#ask(this.#dayMessages(day, shown), DAY_SCHEMA, 'day', cause);
    const reject = (what, l, problem) => this.log.append({ source: 'mind', kind: 'diary_line_rejected', details: { what, day, text: l.text, event_ids: l.event_ids, problem }, cause_id: cause });
    const keep = (what, lines) => (Array.isArray(lines) ? lines : []).map((l) => { const event_ids = idsOf(l); return { ...l, event_ids, text: withoutIds(l.text, event_ids) }; }).filter((l) => { const p = checkLine(l, shown); if (p) reject(what, l, p); return !p; });
    const diary = keep('diary', answer.diary); const insights = keep('insight', answer.insights); const episodes = keep('episode', answer.episodes); const self = keep('self', answer.self);
    if (!diary.length) throw new Error(`No line of the diary for day ${day} held`);
    const vectors = await this.embed(episodes.map((e) => e.text));

    const event = this.log.append({ source: 'mind', kind: 'diary_written', details: { day, lines: diary.length, insights: insights.length, episodes: episodes.length, from_event: from, to_event: to }, cause_id: cause });
    const id = Number(this.db.prepare('INSERT INTO diary (mc_day, from_event, to_event, lines, insights) VALUES (?, ?, ?, ?, ?)').run(day, from, to, JSON.stringify(diary), JSON.stringify(insights)).lastInsertRowid);
    episodes.forEach((e, i) => this.memory.addEpisode({ ...e, importance: Number(e.importance) || 0, embedding: vectors?.[i] ?? null }));
    for (const c of answer.taste_changes ?? []) this.memory.proposeTaste({ ...c, event_ids: (c.event_ids ?? []).filter((n) => shown.has(n) || !this.log.get(n)) }, event);
    this.db.prepare('INSERT INTO self_pages (mc_day, text, diary_id) VALUES (?, ?, ?)').run(day, this.selfPage(self), id);
    this.log.append({ source: 'mind', kind: 'self_written', details: { day, lines: self.length }, cause_id: event });
    await this.learnLessons();
    return id;
  }

  /** Who it is, in the lines that held; what it likes and wants are read from the records, not from the model. */
  selfPage(lines) {
    const goal = this.log.recent(1, 'goal_set')[0]?.details;
    const word = (v) => (Math.abs(v) > 0.7 ? 'strongly' : Math.abs(v) > 0.4 ? 'clearly' : 'a little');
    const likes = this.memory.tastes(0).filter((t) => Math.abs(t.value) >= 0.25 || Math.abs(t.value - t.first) > 0.01).slice(0, 40) // what stands out, and all that life has changed
      .map((t) => `- ${word(t.value)} ${t.value > 0 ? 'drawn to' : 'put off by'} ${inWords(t.thing)}${Math.abs(t.value - t.first) > 0.01 ? ` (at first ${t.first}, now ${t.value})` : ''}`);
    return `# Who I am\n${lines.map((l) => `- ${l.text} [${l.event_ids.map((n) => `#${n}`).join(' ')}]`).join('\n') || '- Nothing yet beyond my nature.'}\n\n# What I like and do not like\n${likes.join('\n') || '- Nothing stands out yet.'}\n\n# What I want\n${goal ? `${goal.goal}\nBecause: ${goal.reason}` : 'Nothing yet.'}`;
  }

  /** Every seven written days become one short chapter that names the days it rests on. */
  async writeChapter() {
    const after = this.db.prepare('SELECT MAX(to_day) d FROM chapters').get().d ?? -1;
    const days = this.db.prepare('SELECT mc_day, lines FROM diary WHERE mc_day > ? ORDER BY mc_day').all(after);
    if (!days.length || days.at(-1).mc_day - days[0].mc_day < CHAPTER_DAYS - 1) return null;
    const week = days.filter((d) => d.mc_day < days[0].mc_day + CHAPTER_DAYS);
    const known = new Set(week.map((d) => d.mc_day)); const cause = this.log.recent(1, 'diary_written')[0]?.id ?? null;
    const text = week.map((d) => `Day ${d.mc_day}: ${JSON.parse(d.lines).map((l) => l.text).join(' ')}`);
    const answer = await this.#ask([
      { role: 'system', content: `You keep the diary of ${this.character.name}. Merge these diary entries into one short chapter of at most eight lines, in ${this.character.name}'s own voice. Use only what the entries say; add nothing. Each line names the days it rests on. Answer with JSON only: {"lines": [{"text", "days"}]}.` },
      { role: 'user', content: `# Who ${this.character.name} is\n${this.character.sheet.trim()}\n\n# The entries\n${text.join('\n\n')}` },
    ], CHAPTER_SCHEMA, 'chapter', cause);
    const numbers = (s) => [...s.matchAll(/(?<![\w.])\d+/g)].map((m) => m[0]);
    const lines = (answer.lines ?? []).filter((l) => l.text?.trim() && l.days?.length && l.days.every((d) => known.has(d))
      && numbers(l.text).every((n) => new RegExp(`\\b${n}\\b`).test(text.join(' '))));
    if (!lines.length) throw new Error('No line of the chapter held');
    this.log.append({ source: 'mind', kind: 'chapter_written', details: { from_day: week[0].mc_day, to_day: week.at(-1).mc_day, lines: lines.length, dropped: answer.lines.length - lines.length }, cause_id: cause });
    return Number(this.db.prepare('INSERT INTO chapters (from_day, to_day, lines) VALUES (?, ?, ?)').run(week[0].mc_day, week.at(-1).mc_day, JSON.stringify(lines)).lastInsertRowid);
  }

  /** Vectors for texts, or null when the model for them does not answer: recall then goes by words. */
  /** Works out the meaning of the lessons that have none yet, a few at a time, in the background. */
  async learnLessons() {
    const open = this.memory.lessonsWithoutVector();
    for (let i = 0; i < open.length; i += 24) {
      const part = open.slice(i, i + 24); const v = await this.embed(part.map((l) => l.text)); if (!v) return;
      part.forEach((l, k) => { if (v[k]) this.memory.addLessonVector(l, v[k]); });
    }
  }

  async embed(texts) {
    if (!texts.length) return [];
    try { return (await this.queue.call('embedding', { input: texts }, { kind: 'embed' })).vectors ?? null; } catch { return null; }
  }

  async #ask(messages, schema, name, cause) {
    const max_tokens = this.queue.config?.roles?.night_shift?.max_tokens ?? 24000;
    const effort = this.queue.config?.roles?.night_shift?.reasoning_effort;
    let problem;
    for (let i = 0; i < 2; i++) {
      // the same request again would only bring the same answer from the cache
      const again = problem ? [...messages, { role: 'user', content: `Your last answer was not usable (${problem}). Think briefly and answer with the JSON only.` }] : messages;
      const res = await this.queue.call('night_shift', { messages: again, response_format: { type: 'json_schema', json_schema: { name, strict: true, schema } }, max_tokens, temperature: 0.5, ...(effort ? { reasoning_effort: effort } : {}) }, { event_id: cause });
      try { return parseAnswer(res.text); } catch (e) { problem = e.message; this.log.append({ source: 'mind', kind: 'model_answer_invalid', details: { role: 'night_shift', problem }, cause_id: cause }); }
    }
    throw new Error(`The night shift gave no usable answer: ${problem}`);
  }

  #dayMessages(day, shown) {
    const n = this.character.name;
    const last = this.db.prepare('SELECT mc_day, lines FROM diary ORDER BY id DESC LIMIT 1').get();
    const self = this.db.prepare('SELECT text FROM self_pages ORDER BY id DESC LIMIT 1').get();
    const tastes = this.memory.tastes(0.15).slice(0, 60).map((t) => `${t.thing} ${t.value}`).join(', ');
    return [{ role: 'system', content: `You are the part of ${n} that looks back on the day in the evening. ${n} lives in a Minecraft survival world. You get the log of the day. The log is the truth: nothing else happened.

Write:
- diary: the day in ${n}'s own voice, 5 to 12 short lines. Each line tells one thing and gives the ids of the events it rests on.
- episodes: 3 to 10 plain accounts of what happened that may be worth remembering later, in the third person, with names, items, places and times as the log has them. importance is from 0 (forgettable) to 1 (it will never forget this).
- insights: 0 to 4 things the day taught ${n}, each with the events that show it. Leave out what the events do not show.
- taste_changes: only where something that happened gave ${n} a reason to feel differently about one thing in the game. thing is its exact game name, change is from -0.25 to 0.25, event_ids are events with that thing in them. Usually there are none or few.
- self: up to 5 lines on who ${n} has shown itself to be so far, in the first person, each with events.

Rules: never state something the named events do not show. Do not guess causes, feelings of others or what lay out of sight. Tell it as someone who lived it: the log's own words, such as call, event, needs_missing, skill, reflex or interrupted, are not words of that world. Keep event ids out of the text. Copy numbers and names exactly, as digits; leave a number out rather than round it. An action_result with ok false did not happen. A project_set or goal_set is a plan, not a deed. Answer with JSON only.` },
    { role: 'user', content: `# Who ${n} is\n${this.character.sheet.trim()}

# What it wrote about itself last\n${self?.text.replace(/ \[#[^\]]*\]/g, '') ?? 'Nothing yet.'}

# Its last diary entry\n${last ? `Day ${last.mc_day}: ${JSON.parse(last.lines).map((l) => l.text).join(' ')}` : 'This is the first.'}

# How it feels about things it has met (-1 away, 1 towards)\n${tastes || 'Nothing stands out.'}

# The log up to dusk of day ${day}\n${[...shown.values()].map(eventLine).join('\n')}` }];
  }
}
