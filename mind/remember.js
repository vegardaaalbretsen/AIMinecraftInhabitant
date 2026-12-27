// Turns events into exact facts the moment they happen, by fixed rules and without a model: where things are, what a
// chest held, where it died, who gave it what. A place it only guesses at never gets in here.
import { thingNamed } from './impressions.js';

const at = (d) => `${d.x} ${d.y} ${d.z}`;

/** @returns {{about:string, subject:string, key:string, value:any, how:string}[]} */
export function factsIn(e) {
  const d = e.details ?? {}; const how = 'seen';
  const here = e.x == null ? null : { x: Math.round(e.x), y: Math.round(e.y), z: Math.round(e.z), dimension: e.dimension };
  if (e.kind === 'home_set') return [{ about: 'place', subject: 'home', key: 'at', value: { x: d.x, y: d.y, z: d.z, dimension: e.dimension }, how }];
  if (e.kind === 'container_seen') return [{ about: 'place', subject: `${d.block ?? 'chest'} at ${at(d)}`, key: 'holds', value: d.contents ?? {}, how }];
  if (e.kind === 'death' && here && d.message) return [{ about: 'place', subject: `where it died on day ${e.mc_day}, time ${e.mc_time}`, key: 'death', value: { ...here, cause: d.message }, how }];
  if (e.kind === 'received' && d.from) return [{ about: 'person', subject: d.from, key: `gave on day ${e.mc_day}, time ${e.mc_time}`, value: { item: d.item, count: d.count }, how }];
  if (e.kind === 'person_met') return [{ about: 'person', subject: d.name, key: 'last_met', value: { day: e.mc_day, x: d.x, y: d.y, z: d.z }, how }];
  if (e.kind === 'action_result' && d.ok) {
    const a = d.args ?? {};
    if (d.skill === 'place' && a.block && a.x != null) return [{ about: 'place', subject: `${a.block} at ${at(a)}`, key: 'placed', value: { by: 'itself', day: e.mc_day }, how }];
    if (d.skill === 'write_sign' && a.x != null) return [{ about: 'place', subject: `sign at ${at(a)}`, key: 'says', value: a.lines ?? a.text ?? null, how }];
    return [{ about: 'skill', subject: d.skill, key: 'last_worked', value: { day: e.mc_day }, how }];
  }
  if (e.kind === 'action_result' && d.reason && !['interrupted', 'replaced', 'body_gone'].includes(d.reason)) {
    return [{ about: 'skill', subject: d.skill, key: `failed: ${d.reason}`, value: { day: e.mc_day, args: d.args ?? {} }, how }];
  }
  return [];
}

/**
 * What a life from before this code has met, as far as its own events show: what it held or saw in a chest, and what
 * came near or hurt it. What it only asked for is left out.
 */
export function metBefore(log) {
  const names = new Set();
  for (const r of log.db.prepare("SELECT details FROM events WHERE kind IN ('action_result', 'container_seen', 'danger', 'damaged', 'received')").all()) {
    const d = JSON.parse(r.details);
    for (const n of [...Object.keys(d.gained ?? {}), ...Object.keys(d.contents ?? {}), d.creature, d.by, d.item]) if (typeof n === 'string') names.add(n);
  }
  return [...new Set([...names].map(thingNamed).filter(Boolean))];
}

/** Learns from every event it has not yet looked at, so a restart, or a life older than this code, misses nothing. */
export function catchUp(memory) {
  const { db, log } = memory;
  const from = Number(db.prepare("SELECT value FROM meta WHERE key = 'facts_upto'").get()?.value ?? 0);
  let last = from; let n = 0;
  db.exec('BEGIN');
  try {
    for (const row of db.prepare('SELECT id FROM events WHERE id > ? ORDER BY id').all(from)) {
      for (const f of factsIn(memory.event(row.id))) { memory.learn({ ...f, event_id: row.id }); n++; }
      last = row.id;
    }
    db.prepare("INSERT INTO meta (key, value) VALUES ('facts_upto', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(String(last));
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  return n;
}
