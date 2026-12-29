// The world as it knows it, beside what it has put up itself (own.js, buildings.js): the holes it dug, the places of
// others it has seen, and where it last met whom. All read from the log, so it outlives every restart. Only what it did
// or saw itself is in here, or what somebody told it, and then as their words (rule 7).
import { toldPlace } from './instincts.js';
import { describeAsks } from './ask.js';
import { leftStanding } from './own.js';

const STRETCH = 20; // blocks: less is a scratch in the ground and no way to go on with
const JOINED = 4;  // blocks: dug this close to another hole, it is the same one
const ONE = 16;    // blocks: things of others this close together are one place
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const away = (a, w) => (w?.x == null ? '' : `, ${Math.round(flat(a, w))} blocks from here`);
const at = (p) => `${Math.round(p.x)} ${Math.round(p.y)} ${Math.round(p.z)}`;
const AXES = ['x', 'y', 'z'];

/** What it calls its places, in its own words, newest first. A place has one name and a name one place: the last that was given. */
export function namedPlaces(log) {
  const out = [];
  for (const r of log.db.prepare("SELECT mc_day, details FROM events WHERE kind = 'place_named' ORDER BY id DESC").all()) {
    const d = JSON.parse(r.details); if (out.some((o) => o.name.toLowerCase() === d.name.toLowerCase() || (flat(o, d) <= 3 && Math.abs(o.y - d.y) <= 3))) continue;
    out.push({ ...d, day: r.mc_day });
  }
  return out;
}

const within = (h, p, by = 3) => AXES.every((k) => p[k] >= h[k][0] - by && p[k] <= h[k][1] + by);
const near3 = (a, b, r) => flat(a, b) <= r && Math.abs(a.y - b.y) <= r;

/** The names it may keep: of places that are there, by what it has dug, put up or slept in. Nothing is named that is only meant to be. */
export function namesToKeep(log, given, { own = [], home = null } = {}) {
  const holes = diggings(log); const known = namedPlaces(log);
  return (given ?? []).filter((g) => g?.name?.trim() && ['x', 'y', 'z'].every((k) => Number.isFinite(g[k])))
    .filter((g) => holes.some((h) => within(h, g, 6) || near3(h.to, g, 6) || (h.from && near3(h.from, g, 6))) || [...own, home].some((p) => p && near3(p, g, 16)))
    .filter((g) => !known.some((k) => k.name === g.name.trim() && (k.kind ?? 'other') === (g.kind ?? 'other') && near3(k, g, 16))).slice(0, 6)
    .map((g) => ({ name: g.name.trim().slice(0, 60), kind: g.kind ?? 'other', use: String(g.use ?? '').slice(0, 200), x: Math.round(g.x), y: Math.round(g.y), z: Math.round(g.z) }));
}

/** The part of a hole that an old action's words still show: before dug_out there was nothing else. */
function fromWords(r, d) {
  const cells = [...String(d.message ?? '').matchAll(/Broke [a-z_]+ at x:(-?\d+)\S*, y:(-?\d+)\S*, z:(-?\d+)/g)].map((m) => ({ x: +m[1], y: +m[2], z: +m[3] }));
  if (cells.length < 4 || r.x == null) return null;
  const box = Object.fromEntries(AXES.map((k) => [k, [Math.min(...cells.map((c) => c[k])), Math.max(...cells.map((c) => c[k]))]]));
  const n = Object.entries(d.gained ?? {}).filter(([k]) => /^(cobble|cobbled_|andesite|diorite|granite|tuff|dirt|gravel)/.test(k)).reduce((s, [, c]) => s + c, 0);
  return { ...box, to: { x: r.x, y: r.y, z: r.z }, from: null, blocks: n || cells.length, part: true };
}

/** Every hole it has dug, largest first. */
export function diggings(log) {
  const first = log.db.prepare("SELECT MIN(id) i FROM events WHERE kind = 'dug_out'").get().i ?? Infinity; const out = [];
  const rows = log.db.prepare(`SELECT id, mc_day, x, y, z, dimension, kind, details FROM events WHERE kind = 'dug_out'
    OR (kind = 'action_result' AND json_extract(details, '$.skill') IN ('quarry', 'prospect', 'dig_way')) ORDER BY id`).all();
  for (const r of rows) {
    const d = JSON.parse(r.details); const h = r.kind === 'dug_out' ? d : r.id < first ? fromWords(r, d) : null; if (!h) continue;
    const it = { x: [...h.x], y: [...h.y], z: [...h.z], from: h.from, to: h.to, blocks: h.blocks, under: h.under ?? h.blocks, ends: h.blocks >= STRETCH ? [h.from, h.to].filter(Boolean) : [], deep: h.to, part: !!h.part, first: r.mc_day, last: r.mc_day, dimension: r.dimension };
    // it may join two that were apart until now
    for (let o; (o = out.find((q) => q.dimension === it.dimension && AXES.every((k) => q[k][0] - JOINED <= it[k][1] && it[k][0] - JOINED <= q[k][1])));) {
      out.splice(out.indexOf(o), 1);
      for (const k of AXES) it[k] = [Math.min(o[k][0], it[k][0]), Math.max(o[k][1], it[k][1])];
      it.ends = [...o.ends, ...it.ends]; if (o.deep.y <= it.deep.y) it.deep = o.deep; // where it is deepest is where a way down goes on
      it.from = o.from ?? it.from; it.blocks += o.blocks; it.under += o.under; it.part &&= o.part; it.first = Math.min(o.first ?? it.first, it.first);
    }
    out.push(it);
  }
  return out.sort((a, b) => b.blocks - a.blocks);
}

/** Places of somebody else that it has seen. */
export function othersPlaces(log) {
  const out = [];
  for (const r of log.db.prepare("SELECT mc_day, details FROM events WHERE kind = 'others_place_seen' ORDER BY id").all()) {
    const d = JSON.parse(r.details); if (isOwn(log, d)) continue; let p = out.find((o) => flat(o, d) <= ONE);
    if (!p) out.push(p = { x: d.x, y: d.y, z: d.z, things: new Map(), who: new Set(), room: null });
    p.things.set(`${d.x},${d.y},${d.z}`, d.block); for (const n of d.with ?? []) p.who.add(n); p.room = d.room ?? p.room; p.day = r.mc_day;
  }
  return out;
}

/** Whether it put this very thing down itself: the same kind of block, there. A floor of its own beside somebody's bed does not make the bed its own. */
export function putItself(log, t) {
  return !!log.db.prepare(`SELECT 1 FROM events WHERE (kind = 'block_placed' AND json_extract(details, '$.block') = $b AND ABS(json_extract(details, '$.x') - $x) + ABS(json_extract(details, '$.y') - $y) + ABS(json_extract(details, '$.z') - $z) <= 1)
    OR (kind = 'action_result' AND json_extract(details, '$.skill') = 'place' AND json_extract(details, '$.ok') = 1 AND json_extract(details, '$.args.block') = $b AND ABS(json_extract(details, '$.args.x') - $x) + ABS(json_extract(details, '$.args.y') - $y) + ABS(json_extract(details, '$.args.z') - $z) <= 1) LIMIT 1`).get({ $b: t.block, $x: t.x, $y: t.y, $z: t.z });
}

/** Whether something standing there is its own: it put it there, or sleeps in it. A bed and a door are two blocks. */
export function isOwn(log, t) {
  if (![t?.x, t?.y, t?.z].every(Number.isFinite)) return false; const m = marks(log);
  // to have slept in a bed that somebody else put there does not make it its own
  return m.put.near(t) || (m.home.near(t) && !m.seen.near(t));
}

/** Spots, asked whether one of them is at most a step from a place. */
class Spots {
  whole = new Set(); odd = []; // odd: put down at half a block or the like
  add(p) { if (!p || ![p.x, p.y, p.z].every(Number.isFinite)) return; if ([p.x, p.y, p.z].every(Number.isInteger)) this.whole.add(`${p.x},${p.y},${p.z}`); else this.odd.push({ x: p.x, y: p.y, z: p.z }); }
  near(t) {
    const by = (p) => Math.abs(p.x - t.x) + Math.abs(p.y - t.y) + Math.abs(p.z - t.z) <= 1; if (this.odd.some(by)) return true;
    for (let x = Math.ceil(t.x - 1); x <= t.x + 1; x++) for (let y = Math.ceil(t.y - 1); y <= t.y + 1; y++) for (let z = Math.ceil(t.z - 1); z <= t.z + 1; z++) if (by({ x, y, z }) && this.whole.has(`${x},${y},${z}`)) return true;
    return false;
  }
}

/** What it put down, where it slept and what it saw of others. The log is only added to, so each line of it is read once. */
const MARKS = new WeakMap();
function marks(log) {
  let m = MARKS.get(log); if (!m) MARKS.set(log, m = { upto: 0, put: new Spots(), home: new Spots(), seen: new Spots() });
  const last = log.db.prepare('SELECT MAX(id) n FROM events').get().n ?? 0; if (last === m.upto) return m;
  for (const l of leftStanding(log)) if (l.id > m.upto) m.put.add(l);
  for (const r of log.db.prepare(`SELECT kind, details FROM events WHERE id > ? AND id <= ? AND (kind IN ('block_placed', 'home_set', 'others_place_seen')
    OR (kind = 'action_result' AND json_extract(details, '$.skill') = 'place' AND json_extract(details, '$.ok') = 1))`).all(m.upto, last)) {
    const d = JSON.parse(r.details); if (r.kind === 'home_set') m.home.add(d); else if (r.kind === 'others_place_seen') m.seen.add(d); else m.put.add(r.kind === 'action_result' ? d.args : d);
  }
  m.upto = last; return m;
}

const span = (r) => r[1] - r[0] + 1;
/** All of it in words, one line a place. @param {any} log @param {any} where @param {(n:string)=>string} called @param {{name:string, called:string}[]} kin */
export function describeKnown(log, where, called = (n) => n, kin = []) {
  const names = namedPlaces(log); const told = new Set(); const calls = (h) => { const n = names.filter((x) => !told.has(x) && x.kind !== 'home' && (within(h, x) || near3(h.to, x, 6) || (h.from && near3(h.from, x, 6)))); n.forEach((x) => told.add(x)); return n.map((x) => `what it calls "${x.name}"${x.use ? ` (${x.use})` : ''}, `).join(''); };
  const holes = diggings(log).slice(0, 8).map((h) => `- ${calls(h)}${h.under * 2 >= h.blocks ? 'a hole it dug itself' : 'ground it dug away in the open'}, ${h.part ? `how large it did not note:` : `x ${h.x.join(' to ')}, y ${h.y[0]} to ${h.y[1]}, z ${h.z.join(' to ')}: ${span(h.x)} by ${span(h.z)} and ${span(h.y)} from bottom to top at its widest,`} about ${h.blocks} blocks dug out of it${h.from ? `, begun at ${at(h.from)}` : ''}, and its deepest end is at ${at(h.deep)}${away(h.deep, where)}, last worked at on day ${h.last}`);
  const others = othersPlaces(log).slice(-8).map((p) => {
    const n = {}; for (const b of p.things.values()) n[b] = (n[b] ?? 0) + 1; const r = p.room;
    return `- a place of ${p.who.size ? `somebody else, where it saw ${[...p.who].map(called).join(' and ')}` : 'somebody else, it does not know whose'}, around ${at(p)}${away(p, where)}: ${Object.entries(n).map(([k, c]) => `${c} ${k}`).join(', ')}${r ? (r.closed ? `; the bed stands in a closed room with ${r.floor} blocks of floor` : '; the bed stands in no closed room') : ''}. Last seen on day ${p.day}`;
  });
  const met = kin.map((k) => {
    const e = log.db.prepare("SELECT mc_day, details FROM events WHERE kind IN ('person_met', 'person_left') AND json_extract(details, '$.x') IS NOT NULL AND json_extract(details, '$.name') = ? ORDER BY id DESC LIMIT 1").get(k.name); const told = toldPlace(log, k.name); if (!e && !told) return null;
    const d = e && JSON.parse(e.details); return `- ${k.called}: ${[d && `last seen on day ${e.mc_day} at ${at(d)}${away(d, where)}`, told].filter(Boolean).join('; ')}`;
  }).filter(Boolean);
  if (holes.length) holes.push('  Each of these is as it left it, with its stairs, its light and what it cut free. dig_way goes on from any end of one when it is given that x y z, and needs no new way down there.');
  const rest = names.filter((x) => !told.has(x)).slice(0, 8).map((x) => `- what it calls "${x.name}", at ${at(x)}${away(x, where)}${x.use ? `: ${x.use}` : ''}`);
  return [...rest, ...holes, ...others, ...met, ...describeAsks(log, called)];
}
