// The event log: one SQLite file per character, only ever added to.
// Every later part of the mind reads its history from here, so rows are never changed or deleted.
// A correction is a new event whose cause_id points at the event it corrects.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

export const SCHEMA_VERSION = 1;

/**
 * Event kinds known so far. These are things that happen to the body or the system.
 * They are never goal types: a goal is text the character writes, stored in details.
 */
export const KINDS = new Set([
  // the life process
  'life_started', 'life_stopping', 'life_stopped',
  'body_started', 'body_exited', 'body_restart_scheduled',
  // the connection
  'connected', 'spawned', 'disconnected', 'kicked', 'server_unreachable',
  // the body
  'death', 'respawned', 'slept', 'woke', 'phantom_seen', 'mode_interrupted', 'reflex_gave_up', 'blocked_command',
  'damaged', 'danger', 'reflex_started', 'reflex_finished', 'received', 'thrown_near', 'container_seen', 'loss_noticed', 'block_placed', 'dug_out', 'critique',
  'looked_at', // what it saw with its own eyes, and how it struck it: mind/looking.js
  'place_named', // what it calls a place of its own: mind/places.js
  // the mind (phase 01): each points at the record that caused it
  'mind_restored', 'mind_error', 'model_answer_invalid',
  'director_woke', 'strategy_set', 'dream_set', 'dream_kept', 'dream_reached', 'night_spent', 'own_work_lost', 'goal_set', 'goal_kept', 'project_set', 'project_finished', 'project_failed', 'project_stalled',
  'action_kept', 'death_place_visited', 'death_place_empty',
  'plan_set', 'plan_kept', 'plan_part_done', 'design_drawn', // mind/drawing.js
  'others_place_seen', // mind/places.js
  'place_shared', 'place_told', // what is for everybody: mind/commons.js
  'claim_checked', // a line held against what is so, and what was wrong in it: mind/truth.js
  'creature_seen', // an animal, where it was: mind/sightings.js
  'step_set', 'action_chosen', 'action_blocked', 'action_result', 'home_set', 'home_seen',
  'safe_mode_entered', 'safe_mode_left',
  // memory (phase 03a)
  'first_impressions', 'person_met', 'taste_changed', 'taste_change_rejected', 'diary_written', 'diary_line_rejected', 'chapter_written', 'self_written',
  // choosing (phase 03b): choice_input is the exact input of a decision, so it can be replayed
  'choice_input', 'goal_resumed', 'goal_finished', 'goal_dropped', 'willingness_set',
  // talking (phase 04)
  'heard', 'said', 'unsaid', 'person_near', 'person_left', 'request_heard', 'request_answered',
  'taught', // how something is done, explained by somebody: mind/craft.js
  'promise_made', 'promise_kept', 'promise_broken', 'promise_lapsed', 'told_to_stop', 'told_to_go_on', 'asked_for_help',
  // models
  'models_unavailable', 'models_available',
  // tests and the human
  'test_note', 'correction',
]);

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS events (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  life_id    TEXT    NOT NULL,
  real_time  TEXT    NOT NULL,
  mc_day     INTEGER,
  mc_time    INTEGER CHECK (mc_time IS NULL OR (mc_time >= 0 AND mc_time < 24000)),
  dimension  TEXT,
  x REAL, y REAL, z REAL,
  source     TEXT    NOT NULL,
  kind       TEXT    NOT NULL,
  details    TEXT    NOT NULL DEFAULT '{}' CHECK (json_valid(details)),
  cause_id   INTEGER REFERENCES events(id)
);
CREATE INDEX IF NOT EXISTS events_kind  ON events(kind);
CREATE INDEX IF NOT EXISTS events_day   ON events(mc_day, mc_time);
CREATE INDEX IF NOT EXISTS events_cause ON events(cause_id);
CREATE TRIGGER IF NOT EXISTS events_no_update BEFORE UPDATE ON events BEGIN SELECT RAISE(ABORT, 'events are append-only'); END;
CREATE TRIGGER IF NOT EXISTS events_no_delete BEFORE DELETE ON events BEGIN SELECT RAISE(ABORT, 'events are append-only'); END;
CREATE TRIGGER IF NOT EXISTS events_cause_exists BEFORE INSERT ON events
  WHEN NEW.cause_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM events WHERE id = NEW.cause_id)
  BEGIN SELECT RAISE(ABORT, 'cause_id must name an earlier event'); END;

CREATE TABLE IF NOT EXISTS model_calls (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id       INTEGER REFERENCES events(id),
  real_time      TEXT    NOT NULL,
  role           TEXT    NOT NULL,
  model          TEXT,
  attempt        INTEGER NOT NULL,
  status         TEXT    NOT NULL,
  first_token_ms INTEGER,
  total_ms       INTEGER,
  request        TEXT    NOT NULL,
  response       TEXT,
  error          TEXT
);
CREATE INDEX IF NOT EXISTS model_calls_time ON model_calls(real_time);
CREATE TRIGGER IF NOT EXISTS model_calls_no_update BEFORE UPDATE ON model_calls BEGIN SELECT RAISE(ABORT, 'model_calls are append-only'); END;
CREATE TRIGGER IF NOT EXISTS model_calls_no_delete BEFORE DELETE ON model_calls BEGIN SELECT RAISE(ABORT, 'model_calls are append-only'); END;
`;

/**
 * @typedef {{mc_day?:number|null, mc_time?:number|null, dimension?:string|null, x?:number|null, y?:number|null, z?:number|null}} Where
 * @typedef {{source:string, kind:string, details?:object, cause_id?:number|null, where?:Where|null, real_time?:string}} NewEvent
 */

export class EventLog {
  /**
   * @param {string} file path to the database, or ':memory:' in tests
   * @param {{lifeId:string, where?:() => Where|null, now?:() => Date}} o
   *   where() gives the current game time and place, for events that do not bring their own.
   */
  constructor(file, { lifeId, where = () => null, now = () => new Date() }) {
    if (file !== ':memory:') mkdirSync(path.dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
    this.db.exec(SCHEMA);
    const v = this.db.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get();
    if (!v) this.db.prepare("INSERT INTO meta (key, value) VALUES ('schema_version', ?)").run(String(SCHEMA_VERSION));
    else if (Number(v.value) !== SCHEMA_VERSION) throw new Error(`Event log has schema ${v.value}, this code expects ${SCHEMA_VERSION}`);
    this.lifeId = lifeId;
    this.where = where;
    this.now = now;
    this.insertEvent = this.db.prepare(`INSERT INTO events (life_id, real_time, mc_day, mc_time, dimension, x, y, z, source, kind, details, cause_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    this.insertCall = this.db.prepare(`INSERT INTO model_calls (event_id, real_time, role, model, attempt, status, first_token_ms, total_ms, request, response, error)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  }

  /** Adds one event and returns its id. Write it before acting on it. @param {NewEvent} e */
  append(e) {
    if (!KINDS.has(e.kind)) throw new Error(`Unknown event kind "${e.kind}". Add it to KINDS in mind/log.js.`);
    if (!e.source) throw new Error('An event needs a source');
    const w = e.where ?? this.where() ?? {};
    const r = this.insertEvent.run(
      this.lifeId, e.real_time ?? this.now().toISOString(),
      num(w.mc_day), num(w.mc_time), w.dimension ?? null, num(w.x), num(w.y), num(w.z),
      e.source, e.kind, JSON.stringify(e.details ?? {}), e.cause_id ?? null,
    );
    return Number(r.lastInsertRowid);
  }

  /** Records one model call attempt with its full input and output. */
  appendModelCall(c) {
    const r = this.insertCall.run(
      c.event_id ?? null, c.real_time ?? this.now().toISOString(), c.role, c.model ?? null, c.attempt, c.status,
      num(c.first_token_ms), num(c.total_ms), JSON.stringify(c.request), c.response == null ? null : JSON.stringify(c.response), c.error ?? null,
    );
    return Number(r.lastInsertRowid);
  }

  get(id) { return parse(this.db.prepare('SELECT * FROM events WHERE id = ?').get(id)); }

  /** The newest events, oldest first. */
  recent(n = 20, kind = null) {
    const rows = kind
      ? this.db.prepare('SELECT * FROM events WHERE kind = ? ORDER BY id DESC LIMIT ?').all(kind, n)
      : this.db.prepare('SELECT * FROM events ORDER BY id DESC LIMIT ?').all(n);
    return rows.reverse().map(parse);
  }

  /** The event and the chain of events that caused it, newest first. */
  causes(id) {
    const out = [];
    for (let e = this.get(id); e; e = e.cause_id ? this.get(e.cause_id) : null) out.push(e);
    return out;
  }

  /** Model calls since a time, for the status page. */
  modelCallsSince(isoTime) {
    return this.db.prepare('SELECT role, model, status, attempt, first_token_ms, total_ms, real_time FROM model_calls WHERE real_time >= ? ORDER BY id').all(isoTime);
  }

  close() { this.db.close(); }
}

/** Opens the log of one life at data/<life>/life.db. */
export function openLifeLog(dataDir, lifeId, where) {
  return new EventLog(path.join(dataDir, 'life.db'), { lifeId, where });
}

const num = (v) => (v == null || Number.isNaN(Number(v)) ? null : Number(v));
const parse = (row) => (row ? { ...row, details: JSON.parse(row.details) } : undefined);
