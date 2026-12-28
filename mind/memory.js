// What the character remembers, in the same database as its event log. The log stays the truth; everything here points
// back at it. Exact things (a place, a count, a promise) are facts of their own and never only part of a summary.
// Nothing is overwritten: a fact, a taste or a Self page that changes gets a new row, and the newest one counts.
import { inWords, pull, thingNamed, NEUTRAL } from './impressions.js';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS impressions (
  thing TEXT PRIMARY KEY, pull REAL NOT NULL, mc_day INTEGER, event_id INTEGER NOT NULL REFERENCES events(id)
);
CREATE TABLE IF NOT EXISTS tastes (
  id INTEGER PRIMARY KEY, thing TEXT NOT NULL REFERENCES impressions(thing), value REAL NOT NULL, was REAL NOT NULL,
  why TEXT NOT NULL, event_ids TEXT NOT NULL CHECK (json_valid(event_ids)), mc_day INTEGER, event_id INTEGER NOT NULL REFERENCES events(id)
);
CREATE TABLE IF NOT EXISTS facts (
  id INTEGER PRIMARY KEY, about TEXT NOT NULL CHECK (about IN ('place','person','promise','skill')), subject TEXT NOT NULL, key TEXT NOT NULL,
  value TEXT NOT NULL CHECK (json_valid(value)), how TEXT NOT NULL CHECK (how IN ('seen','told','guessed')),
  mc_day INTEGER, event_id INTEGER NOT NULL REFERENCES events(id), confirmed_day INTEGER, confirmed_by INTEGER REFERENCES events(id)
);
CREATE INDEX IF NOT EXISTS facts_subject ON facts(about, subject, key);
CREATE TABLE IF NOT EXISTS episodes (
  id INTEGER PRIMARY KEY, mc_day INTEGER, mc_time INTEGER, dimension TEXT, x REAL, y REAL, z REAL,
  text TEXT NOT NULL, importance REAL NOT NULL CHECK (importance BETWEEN 0 AND 1), event_ids TEXT NOT NULL CHECK (json_valid(event_ids)), embedding TEXT
);
CREATE TABLE IF NOT EXISTS diary (
  id INTEGER PRIMARY KEY, mc_day INTEGER NOT NULL, from_event INTEGER NOT NULL, to_event INTEGER NOT NULL,
  lines TEXT NOT NULL CHECK (json_valid(lines)), insights TEXT NOT NULL CHECK (json_valid(insights))
);
CREATE TABLE IF NOT EXISTS lesson_vectors (diary_id INTEGER NOT NULL REFERENCES diary(id), n INTEGER NOT NULL, embedding TEXT NOT NULL, PRIMARY KEY (diary_id, n));
CREATE TABLE IF NOT EXISTS chapters (id INTEGER PRIMARY KEY, from_day INTEGER NOT NULL, to_day INTEGER NOT NULL, lines TEXT NOT NULL CHECK (json_valid(lines)));
CREATE TABLE IF NOT EXISTS self_pages (id INTEGER PRIMARY KEY, mc_day INTEGER, text TEXT NOT NULL, diary_id INTEGER REFERENCES diary(id));
${['impressions', 'tastes', 'diary', 'chapters', 'self_pages'].map((t) => `
CREATE TRIGGER IF NOT EXISTS ${t}_no_update BEFORE UPDATE ON ${t} BEGIN SELECT RAISE(ABORT, '${t} are only added to'); END;`).join('')}
${['impressions', 'tastes', 'facts', 'episodes', 'diary', 'chapters', 'self_pages'].map((t) => `
CREATE TRIGGER IF NOT EXISTS ${t}_no_delete BEFORE DELETE ON ${t} BEGIN SELECT RAISE(ABORT, '${t} are only added to'); END;`).join('')}
`;

export const TASTE_STEP = 0.25; // the most one change can move a taste
const DAY = 24000;

export class Memory {
  /** @param {{log:import('./log.js').EventLog, seed:number, temper?:{intensity:number, warmth:number}}} o */
  constructor({ log, seed, temper = NEUTRAL }) {
    Object.assign(this, { log, db: log.db, seed, temper });
    this.db.exec(SCHEMA);
    this.known = new Set(this.db.prepare('SELECT thing FROM impressions').all().map((r) => r.thing));
  }

  /** An event with the day it was in this life. Someone can set the clock back to day 0; the life goes on from the day it had. */
  event(id) {
    const e = this.log.get(id);
    return e?.mc_day == null ? e : { ...e, mc_day: this.db.prepare('SELECT MAX(mc_day) d FROM events WHERE id <= ?').get(id).d };
  }

  // ---------------------------------------------------------------- first impressions and tastes

  /** Things it has just come across. New ones get their impression, saved at once. Returns the new ones. */
  meet(things, cause = null) {
    const fresh = things.filter((t) => !this.known.has(t));
    if (!fresh.length) return [];
    const felt = fresh.map((t) => ({ thing: t, pull: pull(this.seed, t, this.temper) }));
    this.#together(() => {
      const event = this.log.append({ source: 'mind', kind: 'first_impressions', details: { felt }, cause_id: cause });
      const day = this.log.get(event).mc_day;
      for (const f of felt) this.db.prepare('INSERT INTO impressions (thing, pull, mc_day, event_id) VALUES (?, ?, ?, ?)').run(f.thing, f.pull, day, event);
    });
    for (const t of fresh) this.known.add(t);
    return felt;
  }

  /** How it feels about a thing now, or null when it never met it. */
  taste(name) {
    const t = thingNamed(name);
    const first = t && this.db.prepare('SELECT pull, mc_day FROM impressions WHERE thing = ?').get(t);
    if (!first) return null;
    const last = this.db.prepare('SELECT value, why FROM tastes WHERE thing = ? ORDER BY id DESC LIMIT 1').get(t);
    return { thing: t, value: last?.value ?? first.pull, first: first.pull, why: last?.why ?? null, since_day: first.mc_day };
  }

  /** The strongest feelings, towards or away. */
  tastes(least = 0.3) {
    return this.db.prepare(`SELECT i.thing, i.pull first, COALESCE((SELECT value FROM tastes t WHERE t.thing = i.thing ORDER BY id DESC LIMIT 1), i.pull) value FROM impressions i`).all()
      .filter((t) => Math.abs(t.value) >= least).sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
  }

  /**
   * A change the model proposes. Code decides: the thing must be one it has met, every event must exist, be no part of
   * an earlier change of the same taste, and have the thing in it. At most TASTE_STEP at a time.
   */
  proposeTaste({ thing: name, change, why, event_ids: ids }, cause = null) {
    const refuse = (problem) => { this.log.append({ source: 'mind', kind: 'taste_change_rejected', details: { thing: name, change, why, event_ids: ids, problem }, cause_id: cause }); return { ok: false, problem }; };
    const now = this.taste(name);
    if (!now) return refuse('it has never met such a thing');
    if (!Number.isFinite(change) || change === 0) return refuse('no change was given');
    if (!String(why ?? '').trim()) return refuse('no reason was given');
    if (!Array.isArray(ids) || !ids.length) return refuse('no events were named');
    const used = new Set(this.db.prepare('SELECT event_ids FROM tastes WHERE thing = ?').all(now.thing).flatMap((r) => JSON.parse(r.event_ids)));
    const bare = now.thing.split(':')[1];
    for (const id of ids) {
      const e = Number.isInteger(id) ? this.log.get(id) : null;
      if (!e) return refuse(`event ${id} does not exist`);
    }
    // Of the events it names, only those that happened and have the thing in them count. One must be left.
    const problems = [];
    ids = ids.filter((id) => {
      const e = this.log.get(id);
      const p = used.has(id) ? `event ${id} has already changed this taste` : !LIVED.has(e.kind) ? `event ${id} is a thought or a system record, not something that happened`
        : !mentions(e.details, bare) ? `event ${id} has nothing to do with ${bare}` : null;
      if (p) problems.push(p);
      return !p;
    });
    if (!ids.length) return refuse(problems[0]);
    const value = round(clamp(now.value + clamp(change, -TASTE_STEP, TASTE_STEP), -1, 1));
    this.#together(() => {
      const event = this.log.append({ source: 'mind', kind: 'taste_changed', details: { thing: now.thing, was: now.value, value, why, event_ids: ids }, cause_id: cause });
      this.db.prepare('INSERT INTO tastes (thing, value, was, why, event_ids, mc_day, event_id) VALUES (?, ?, ?, ?, ?, ?, ?)').run(now.thing, value, now.value, why, JSON.stringify(ids), this.log.get(event).mc_day, event);
    });
    return { ok: true, value };
  }

  /** How it feels about things, in words: what stands out, and whatever of `near` it feels anything about. */
  tasteWords(near = [], { n = 25, least = 0.3 } = {}) {
    const all = this.tastes(0.05); const here = new Set(near);
    return all.filter((t, i) => (i < n && Math.abs(t.value) >= least) || here.has(t.thing)).map((t) => {
      const v = Math.abs(t.value); const why = this.taste(t.thing).why;
      return { thing: t.thing, text: `${v > 0.7 ? 'strongly' : v > 0.4 ? 'clearly' : v > 0.15 ? 'a little' : 'faintly'} ${t.value > 0 ? 'drawn to' : 'put off by'} ${inWords(t.thing)}${why ? ` (because: ${why})` : ''}${here.has(t.thing) ? ', which is here now' : ''}` };
    });
  }

  // ---------------------------------------------------------------- facts: places, people, promises, skills

  /** Learns or confirms one fact. The same value again only moves the date it was last confirmed. */
  learn({ about, subject, key, value, how = 'seen', event_id }) {
    const v = JSON.stringify(value); const e = this.event(event_id);
    if (!e) throw new Error(`A fact needs an event that exists, not ${event_id}`);
    const last = this.db.prepare('SELECT id, value, how FROM facts WHERE about = ? AND subject = ? AND key = ? ORDER BY id DESC LIMIT 1').get(about, subject, key);
    if (last?.value === v && (last.how === how || how !== 'seen')) { this.db.prepare('UPDATE facts SET confirmed_day = ?, confirmed_by = ? WHERE id = ?').run(e.mc_day, e.id, last.id); return last.id; }
    return Number(this.db.prepare('INSERT INTO facts (about, subject, key, value, how, mc_day, event_id, confirmed_day, confirmed_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(about, subject, key, v, how, e.mc_day, e.id, e.mc_day, e.id).lastInsertRowid);
  }

  /** What it knows now, looked up exactly: all of a kind, or one subject. Older values are in `history`. */
  facts(about, subject = null) {
    const rows = this.db.prepare(`SELECT * FROM facts WHERE id IN (SELECT MAX(id) FROM facts WHERE about = ? ${subject == null ? '' : 'AND subject = ?'} GROUP BY subject, key) ORDER BY id`).all(...(subject == null ? [about] : [about, subject]));
    return rows.map(parseFact);
  }
  history(about, subject, key) { return this.db.prepare('SELECT * FROM facts WHERE about = ? AND subject = ? AND key = ? ORDER BY id').all(about, subject, key).map(parseFact); }

  // ---------------------------------------------------------------- episodes and recall

  addEpisode({ text, importance, event_ids: ids, embedding = null }) {
    const e = this.event(ids[0]);
    return Number(this.db.prepare('INSERT INTO episodes (mc_day, mc_time, dimension, x, y, z, text, importance, event_ids, embedding) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(e.mc_day, e.mc_time, e.dimension, e.x, e.y, e.z, text, clamp(importance, 0, 1), JSON.stringify(ids), embedding ? JSON.stringify(embedding) : null).lastInsertRowid);
  }

  /** Episodes ranked by how recent, important, relevant and near they are. @param {{text?:string, embedding?:number[]|null, where?:object|null, n?:number}} q */
  recall({ text = '', embedding = null, where = null, n = 8 }) {
    this.vectors ??= new Map(); // an episode is never changed, so its embedding is read once
    const now = where?.mc_day != null ? where.mc_day * DAY + (where.mc_time ?? 0) : null;
    return this.db.prepare('SELECT * FROM episodes').all().map((r) => {
      const age = now == null || r.mc_day == null ? 0 : Math.max(0, now - (r.mc_day * DAY + (r.mc_time ?? 0))) / DAY;
      const recent = 0.9 ** age;
      let e = null;
      if (embedding && r.embedding) { e = this.vectors.get(r.id); if (!e) this.vectors.set(r.id, e = Float32Array.from(JSON.parse(r.embedding))); }
      const relevant = e && e.length === embedding.length ? Math.max(0, cosine(embedding, e)) : overlap(text, r.text);
      const far = where?.x != null && r.x != null && where.dimension === r.dimension ? Math.hypot(where.x - r.x, where.y - r.y, where.z - r.z) : Infinity;
      const near = Math.exp(-far / 32);
      return { ...r, event_ids: JSON.parse(r.event_ids), embedding: undefined, score: recent + r.importance + 2 * relevant + near, parts: { recent, important: r.importance, relevant, near } };
    }).sort((a, b) => b.score - a.score).slice(0, n);
  }

  /** What its days have taught it, in its own words, one row a lesson. A diary is never changed, so each is read once. */
  #lessons() {
    this.taught ??= { last: 0, rows: [] };
    for (const d of this.db.prepare('SELECT id, mc_day, insights FROM diary WHERE id > ? ORDER BY id').all(this.taught.last)) {
      JSON.parse(d.insights).forEach((l, n) => this.taught.rows.push({ diary_id: d.id, n, mc_day: d.mc_day, text: l.text, event_ids: l.event_ids ?? [], vector: null }));
      this.taught.last = d.id;
    }
    return this.taught.rows;
  }

  /** Lessons whose meaning has not been worked out yet. */
  lessonsWithoutVector() {
    const has = new Set(this.db.prepare('SELECT diary_id, n FROM lesson_vectors').all().map((r) => `${r.diary_id}:${r.n}`));
    return this.#lessons().filter((l) => !has.has(`${l.diary_id}:${l.n}`));
  }

  addLessonVector(l, vector) { this.db.prepare('INSERT OR IGNORE INTO lesson_vectors (diary_id, n, embedding) VALUES (?, ?, ?)').run(l.diary_id, l.n, JSON.stringify(vector)); }

  /**
   * The lessons that fit: most by meaning, to what it is after (`text`, `embedding`), and some by words, to how things
   * stand this moment (`now`). The same lesson learned on several days is told once, as it was put last.
   */
  lessons({ text = '', embedding = null, now = '', day = null, n = 5, urgent = 3 }) {
    const all = this.#lessons();
    if (embedding) for (const r of this.db.prepare('SELECT * FROM lesson_vectors WHERE rowid > ? ORDER BY rowid').all(this.vectorsRead ?? 0)) { const l = all.find((x) => x.diary_id === r.diary_id && x.n === r.n); if (l) l.vector = Float32Array.from(JSON.parse(r.embedding)); }
    if (embedding) this.vectorsRead = this.db.prepare('SELECT MAX(rowid) m FROM lesson_vectors').get().m ?? 0;
    const fresh = (l) => 0.15 * 0.97 ** (day == null ? 0 : Math.max(0, day - l.mc_day));
    const out = [];
    const same = (a, b) => (a.vector && b.vector ? cosine(a.vector, b.vector) > 0.86 : overlap(a.text, b.text) > 0.7);
    const take = (score, most, least) => {
      let k = 0;
      for (const { l } of all.map((l) => ({ l, s: score(l) })).filter((x) => x.s > least).sort((a, b) => b.s + fresh(b.l) - a.s - fresh(a.l))) {
        if (k >= most) break;
        if (!out.some((o) => o === l || same(o, l))) { out.push(l); k++; }
      }
    };
    if (now) take((l) => overlap(now, l.text), urgent, 0.12);
    take((l) => (embedding && l.vector?.length === embedding.length ? Math.max(0, cosine(embedding, l.vector)) : overlap(text, l.text)), n, 0.05);
    return out.sort((a, b) => a.mc_day - b.mc_day).map(({ mc_day, text: t, event_ids }) => ({ mc_day, text: t, event_ids }));
  }

  #together(work) {
    this.db.exec('BEGIN');
    try { work(); this.db.exec('COMMIT'); } catch (e) { this.db.exec('ROLLBACK'); throw e; }
  }
}

/** Events that happened to it or that it did, as opposed to what it thought or what the machinery reported. */
export const LIVED = new Set(['death', 'respawned', 'slept', 'woke', 'phantom_seen', 'damaged', 'danger', 'reflex_started', 'received', 'container_seen',
  'loss_noticed', 'block_placed', 'action_result', 'home_set', 'project_finished', 'death_place_visited']);

/** What was said and promised. It is remembered and told of, but a taste does not come from talk. */
export const TALK = new Set(['heard', 'said', 'request_answered', 'promise_made', 'promise_kept', 'promise_broken', 'told_to_stop']);

/** Whether something in the game is named anywhere in an event's own data, as a name of its own: `iron_ore` is not `iron`. */
export function mentions(details, name) {
  const { reason, why, message, ...rest } = details ?? {};
  const said = new RegExp(`(^|[^a-z0-9_])${name.replace(/_/g, '[ _]')}([^a-z0-9_]|$)`, 'i');
  return said.test(JSON.stringify(rest)) || said.test(String(message ?? ''));
}

const parseFact = (r) => ({ ...r, value: JSON.parse(r.value) });
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const round = (v) => Math.round(v * 1000) / 1000;
const cosine = (a, b) => { let d = 0; let x = 0; let y = 0; for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; x += a[i] ** 2; y += b[i] ** 2; } return d / (Math.sqrt(x * y) || 1); };
const words = (s) => new Set(String(s).toLowerCase().match(/[a-z0-9]{3,}/g) ?? []);
const overlap = (a, b) => { const x = words(a); if (!x.size) return 0; const y = words(b); return [...x].filter((w) => y.has(w)).length / x.size; };
