// Older than any plan: what it is like to be where it is now, what it is bound to, and what frightens it because it
// has been hurt by it. Worked out by code from the game and the log, so no model decides how it feels. Each says how it
// is, never what to do about it (rule 1).
const DAY = 24000; const at = (e) => (e.mc_day ?? 0) * DAY + (e.mc_time ?? 0);
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const FEAR_DAYS = 6; const SCARES = 32; // blocks round a place where it died that still frighten it

/** What it is like to stay where it is now: 0 is at ease. */
export function comfort(p, home, bed) {
  const w = p.where ?? {}; const dark = p.lit?.spots ? p.lit.dark / p.lit.spots : 0; const night = p.is_day === false;
  const own = home?.closed && bed && w.x != null && flat(w, bed) <= Math.max(3, Math.sqrt(home.floor ?? 9)) + 1 && Math.abs(w.y - bed.y) <= 3 && p.roof;
  if (own) return dark > 0.5 ? [0.25, 'it is in its own room, with its own bed, but the room is dark'] : [0, 'it is in its own room, with its own bed, behind a door and in the light'];
  if (p.in_water) return [0.6, 'it is wet through'];
  if (p.walled_in) return [dark > 0.5 ? 0.9 : 0.75, `it is shut into a hole where it can hardly turn round${dark > 0.5 ? ', in the dark' : ''}, with bare ${p.raining ? 'and wet ' : ''}walls and nothing of its own about it`];
  if (p.closed_space) return [dark > 0.5 ? 0.7 : 0.45, `it is in a closed space that is not its own${dark > 0.5 ? ', in the dark' : ''}`];
  if (night) return [p.roof ? 0.5 : 0.7, p.roof ? 'it is out at night, with something over its head and nothing round it' : `it is out in the open at night${p.raining ? ', in the rain' : ''}`];
  if (p.raining && !p.roof) return [0.45, 'it stands in the rain'];
  return dark > 0.6 && p.roof ? [0.4, 'it is dark here'] : [0.1, 'it is daytime and it can move freely'];
}

/** The place it is bound to, by the nights and the work it has put there, and how far that is. */
export function bond(log, where) {
  if (where?.x == null) return null;
  const nights = log.db.prepare("SELECT x, z FROM events WHERE kind = 'slept' AND x IS NOT NULL ORDER BY id DESC LIMIT 60").all(); const blocks = log.db.prepare("SELECT json_extract(details, '$.x') x, json_extract(details, '$.z') z FROM events WHERE kind = 'block_placed' ORDER BY id DESC LIMIT 3000").all();
  const spots = []; const count = (list, k, weight) => { for (const e of list) { if (e.x == null) continue; let s = spots.find((o) => flat(o, e) <= 40); if (!s) spots.push(s = { x: e.x, z: e.z, nights: 0, blocks: 0, weight: 0 }); s[k]++; s.weight += weight; } };
  count(nights, 'nights', 30); count(blocks, 'blocks', 1);
  const s = spots.sort((a, b) => b.weight - a.weight)[0]; if (!s || s.weight < 60) return null;
  const strong = Math.min(1, s.weight / 600); const far = flat(s, where);
  return { ...s, x: Math.round(s.x), z: Math.round(s.z), far: Math.round(far), level: strong * Math.min(1, Math.max(0, far - 60) / 500) };
}
const bondWords = (b) => `the place it is bound to most is around x ${b.x}, z ${b.z}, where it has slept ${b.nights} time(s) and put down ${b.blocks} blocks with its own hands: ${b.far <= 60 ? 'it is there' : `${b.far} blocks from here`}`;

/** Where somebody said they were, in their own words: the last line of theirs with a place in it. */
export function toldPlace(log, name) {
  const e = log.db.prepare("SELECT mc_day, json_extract(details, '$.text') text FROM events WHERE kind = 'heard' AND json_extract(details, '$.from') = ? ORDER BY id DESC LIMIT 60").all(name).find((r) => /-?\d+\D{1,8}-?\d+/.test(r.text ?? ''));
  return e ? `on day ${e.mc_day} they said: "${e.text.slice(0, 160)}"` : null;
}

/**
 * How it is to be away from somebody it is bound to: nothing while they are together, more with time and with distance.
 * @param {{name:string, called:string, strong:number}} k
 */
export function missing(log, p, k) {
  if ((p.entities ?? []).some((e) => e.name === k.name)) return [0, `${k.called} is right here`];
  const w = p.where ?? {}; const about = (kinds, key) => log.db.prepare(`SELECT mc_day, mc_time, x, z FROM events WHERE kind IN (${kinds.map(() => '?').join()}) AND mc_day IS NOT NULL AND json_extract(details, '$.${key}') = ? ORDER BY id DESC LIMIT 1`).get(...kinds, k.name);
  const seen = about(['person_met', 'person_near', 'person_left'], 'name'); const heard = about(['heard'], 'from'); const days = (e) => Math.max(0, at(w) - at(e)) / DAY;
  const told = toldPlace(log, k.name); const gone = p.online && !p.online.includes(k.name) ? `. ${k.called} is not in this world just now` : `. Where ${k.called} is now it does not know${told ? `, but ${told}` : ' and has not been told; only asking in the chat or finding them shows it'}`; const ago = (d) => (d < 0.05 ? 'just now' : d < 1 ? `${Math.max(1, Math.round(d * 20))} minutes ago` : `${Math.round(d * 10) / 10} days ago`);
  if (!seen) return [(heard ? 0.4 : 0.6) * k.strong, `it has not seen ${k.called} yet in this world${heard ? `, only heard from there, ${ago(days(heard))}` : ''}${gone}`];
  const far = seen.x == null || w.x == null ? 0 : flat(seen, w); const alone = Math.min(days(seen), heard ? days(heard) + days(seen) / 2 : Infinity);
  return [(0.5 * Math.min(1, alone) + 0.5 * Math.min(1, Math.max(0, far - 40) / 300)) * k.strong, `it last saw ${k.called} ${ago(days(seen))}, ${far < 1 ? 'here' : `${Math.round(far)} blocks from here, around x ${Math.round(seen.x)}, z ${Math.round(seen.z)}`}${heard ? `, and last heard a word ${ago(days(heard))}` : ''}${gone}`];
}

/** What it is afraid of here and now, because of what that has done to it before. Fights that went well wear it off. */
export function fear(log, p) {
  const w = p.where ?? {}; const now = at(w);
  const deaths = log.db.prepare("SELECT id, mc_day, mc_time, x, y, z, json_extract(details, '$.message') m FROM events WHERE kind = 'death' AND json_extract(details, '$.message') IS NOT NULL AND mc_day >= ? ORDER BY id DESC LIMIT 20").all((w.mc_day ?? 0) - FEAR_DAYS);
  const fresh = (d) => 0.5 ** (Math.max(0, now - at(d)) / DAY / 2); const felt = [];
  const near = deaths.filter((d) => d.x != null && w.x != null && Math.hypot(d.x - w.x, d.y - w.y, d.z - w.z) <= SCARES);
  if (near.length) felt.push([Math.min(0.8, near.reduce((s, d) => s + 0.6 * fresh(d), 0)), `it died ${near.length > 1 ? `${near.length} times ` : ''}close to here not long ago`]);
  const seen = new Set((p.entities ?? []).filter((e) => e.hostile).map((e) => String(e.name).toLowerCase()));
  for (const c of seen) {
    const by = deaths.filter((d) => new RegExp(`\\b${c.replace(/_/g, ' ')}\\b`, 'i').test(String(d.m).replace(/_/g, ' '))); if (!by.length) continue;
    const won = log.db.prepare("SELECT count(*) n FROM events WHERE id > ? AND kind = 'action_result' AND json_extract(details, '$.ok') = 1 AND json_extract(details, '$.skill') = 'defend'").get(by[0].id).n;
    felt.push([Math.min(1, by.reduce((s, d) => s + 0.7 * fresh(d), 0)) * 0.7 ** won, `there is a ${c.replace(/_/g, ' ')}, and one of those killed it ${by.length > 1 ? `${by.length} times lately` : 'not long ago'}${won ? `, though it has won ${won} fight(s) since` : ''}`]);
  }
  felt.sort((a, b) => b[0] - a[0]);
  return felt.length && felt[0][0] >= 0.05 ? [felt[0][0], felt.map((f) => f[1]).join('; ')] : [0, 'nothing here that has done it harm lately'];
}

/** All three, as needs from 0 (fine) to 1 (urgent), as strongly as this character feels them. */
export function instincts(p, { log, home = null, bed = null, drives = {}, bound = [] }) {
  const out = {}; const add = (k, [v, why]) => { out[k] = { level: Math.round(Math.min(1, Math.max(0, v * (drives[k] ?? 1))) * 100) / 100 || 0, why }; };
  add('comfort', comfort(p, home, bed)); add('fear', fear(log, p));
  const b = bond(log, p.where); if (b) add('attachment', [b.level, bondWords(b)]);
  for (const k of bound) add(`missing ${k.called}`, missing(log, p, k));
  return out;
}
