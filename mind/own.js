// What is its own in the world, and what a death costs it: both read from the event log, so they outlive everything.
// These are facts for the Director and the Planner. Whether a place is home, and whether to have one, is not said here.
const NEAR = 24;      // blocks: what was put within this distance belongs to one place
const LEAST = 4;      // marks: less than this is a stop on the way, not a place
const FURNITURE = /chest$|barrel$|furnace$|smoker$|crafting_table$|_door$|_bed$|anvil$|campfire$|_sign$|lightning_rod$|_table$/;
const EATS = /^(cooked_.*|bread|apple|golden_apple|carrot|baked_potato|potato|beef|porkchop|mutton|chicken|rabbit|cod|salmon|.*_stew|.*_soup|melon_slice|sweet_berries|glow_berries|pumpkin_pie|cookie|dried_kelp|rotten_flesh)$/;
const PLUG = /^(dirt|grass_block)$/; // what it closes itself in with for a night
const sum = (o) => Object.values(o ?? {}).reduce((s, n) => s + n, 0);
const list = (o, n = 12) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${v} ${k}`).join(', ');
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/** Tables and the like it put down in the middle of other work and did not take up again: the action's words are the only trace. */
export function leftStanding(log) { return [...leftFrom(log).list]; }

/** The log is only ever added to, so each of its lines is read once: read whole for every place it knew of, this took four fifths of a mind's time. */
const LEFT = new WeakMap(); // log -> {upto, list}
function leftFrom(log) {
  let k = LEFT.get(log); if (!k) LEFT.set(log, k = { upto: 0, list: [] });
  const last = log.db.prepare('SELECT MAX(id) n FROM events').get().n ?? 0; if (last === k.upto) return k;
  for (const r of log.db.prepare("SELECT id, mc_day, json_extract(details, '$.message') m FROM events WHERE id > ? AND id <= ? AND kind = 'action_result' AND json_extract(details, '$.message') LIKE '%Placed %' ORDER BY id").all(k.upto, last)) {
    for (const [, block, x, y, z] of r.m.matchAll(/Placed ([a-z_]+) at \((-?\d+), (-?\d+), (-?\d+)\)/g)) if (FURNITURE.test(block) && !new RegExp(`(Collected|Picked up) [1-9]\\d* ${block}`).test(r.m)) k.list.push({ id: r.id, day: r.mc_day ?? 0, block, x: +x, y: +y, z: +z });
  }
  k.upto = last; return k;
}

/** The places where it has put things that stay, most of its work first. @param {any} log */
export function ownPlaces(log) {
  const spots = new Map(); // "x,y,z" -> {x, y, z, block, day, built}
  const put = (d, block, day, built) => { if (d?.x != null && block) spots.set(`${d.x},${d.y},${d.z}`, { x: d.x, y: d.y, z: d.z, block, day, built }); };
  const stores = new Map(); // chests it put things into, before chests were remembered on their own
  const left = leftStanding(log);
  const rows = log.db.prepare(`SELECT id, mc_day, x, y, z, kind, details FROM events WHERE kind = 'block_placed' OR kind = 'home_set'
    OR (kind = 'action_result' AND json_extract(details, '$.ok') = 1 AND json_extract(details, '$.skill') IN ('place', 'dig', 'store', 'take')) ORDER BY id`).all();
  let day = 0;
  for (const r of rows) {
    while (left.length && left[0].id <= r.id) { const l = left.shift(); put(l, l.block, l.day, false); }
    const d = JSON.parse(r.details); day = Math.max(day, r.mc_day ?? 0); // a clock set back does not make it younger
    if (r.kind === 'block_placed') put(d, d.block, day, true);
    else if (r.kind === 'home_set') put(d, 'bed', day, false);
    else if (d.skill === 'place') { if (!PLUG.test(d.args?.block ?? '')) put(d.args, d.args?.block, day, false); }
    else if (d.skill === 'dig') spots.delete(`${d.args?.x},${d.args?.y},${d.args?.z}`);
    else {
      const chest = [...spots.values()].filter((s) => /chest$|barrel$/.test(s.block) && r.x != null && flat(s, r) <= 6).sort((a, b) => flat(a, r) - flat(b, r))[0];
      if (!chest) continue;
      const k = `${chest.x},${chest.y},${chest.z}`; const c = stores.get(k) ?? stores.set(k, {}).get(k); const it = d.args?.item;
      const moved = d.skill === 'store' ? (it === 'all' ? d.lost ?? {} : { [it]: d.lost?.[it] ?? 0 }) : { [it]: -(d.gained?.[it] ?? 0) };
      for (const [k2, n] of Object.entries(moved)) { c[k2] = Math.max(0, (c[k2] ?? 0) + n); if (!c[k2]) delete c[k2]; }
      chest.day = day;
    }
  }
  for (const l of left) put(l, l.block, l.day, false);
  const places = [];
  for (const s of spots.values()) {
    const weight = s.block === 'bed' ? 20 : FURNITURE.test(s.block) ? 3 : 1;
    const near = places.find((p) => flat(p, s) <= NEAR);
    const p = near ?? { x: s.x, y: s.y, z: s.z, weight: 0, blocks: 0, things: {}, stored: [], first: s.day, last: s.day };
    if (!near) places.push(p);
    p.x += (s.x - p.x) * weight / (p.weight + weight); p.y += (s.y - p.y) * weight / (p.weight + weight); p.z += (s.z - p.z) * weight / (p.weight + weight);
    p.weight += weight; p.first = Math.min(p.first, s.day); p.last = Math.max(p.last, s.day);
    if (FURNITURE.test(s.block) || s.block === 'bed') p.things[s.block] = (p.things[s.block] ?? 0) + 1; else p.blocks++;
    const c = stores.get(`${s.x},${s.y},${s.z}`); if (c && Object.keys(c).length) p.stored.push({ x: s.x, y: s.y, z: s.z, contents: c });
  }
  return places.filter((p) => p.weight >= LEAST || Object.keys(p.things).length).sort((a, b) => b.weight - a.weight).map((p) => ({ ...p, x: Math.round(p.x), y: Math.round(p.y), z: Math.round(p.z) }));
}

/** @param {object[]} places @param {any} where @param {Set<string>} opened chests ("x,y,z") told of elsewhere, from what it saw in them */
export function describeOwn(places, where, opened = new Set()) {
  if (!places.length) return 'It has put nothing anywhere yet that stays.';
  return places.slice(0, 4).map((p, i) => {
    const far = where?.x == null ? '' : `, ${Math.round(flat(p, where))} blocks from here`;
    const put = [p.blocks && `${p.blocks} blocks`, list(p.things)].filter(Boolean).join(', ');
    const kept = p.stored.filter((c) => !opened.has(`${c.x},${c.y},${c.z}`)).map((c) => ` In the chest at ${c.x} ${c.y} ${c.z} it left ${list(c.contents)}, by its own count; it has not looked since.`).join('');
    return `- around ${p.x} ${p.y} ${p.z}${far}: it has put ${put} there${p.first === p.last ? `, on day ${p.first}` : `, from day ${p.first} to day ${p.last}`}${i === 0 && places.length > 1 ? '; more of its work stands here than anywhere else' : ''}.${kept}`;
  }).join('\n');
}

/** What it can say in exact numbers: a count is never left to a model, which took 18 for 29. */
export function tallies(log) {
  const n = (sql) => log.db.prepare(sql).get(); const deaths = log.db.prepare("SELECT mc_day, x, y, z, json_extract(details, '$.message') m FROM events WHERE kind = 'death' AND json_extract(details, '$.message') IS NOT NULL ORDER BY id").all();
  const how = {}; for (const d of deaths) { const k = String(d.m).replace(/^\S+ /, '').replace(/ using .*$/, ''); how[k] = (how[k] ?? 0) + 1; }
  const goals = log.db.prepare("SELECT json_extract(details, '$.goal') g FROM events WHERE kind = 'goal_finished' ORDER BY id").all();
  const born = n('SELECT MIN(mc_day) d FROM events')?.d; const slept = n("SELECT COUNT(*) c FROM events WHERE kind = 'slept'").c;
  return [`died ${deaths.length} time(s) in all${deaths.length ? ` (${list(how, 8).replace(/(\d+) ([^,]+)/g, '$1 x $2')}), the last time on day ${deaths.at(-1).mc_day}: ${String(deaths.at(-1).m).replace(/^\S+ /, '')}${deaths.at(-1).x == null ? '' : `, at ${Math.round(deaths.at(-1).x)} ${Math.round(deaths.at(-1).y)} ${Math.round(deaths.at(-1).z)}`}` : ''}`,
    slept ? `slept in a bed ${slept} time(s)` : null, `reached ${goals.length} goal(s)${goals.length ? `, the last ones: ${goals.slice(-3).map((g) => g.g).join(' / ')}` : ''}`, born == null ? null : `been in this world since day ${born}`].filter(Boolean).join('; ');
}

/** Every death with things on it, and what came of them. */
export function losses(log) {
  const rows = log.db.prepare(`SELECT id, x, y, z, real_time, kind, details FROM events WHERE kind IN ('death', 'death_place_visited')
    OR (kind = 'action_result' AND json_extract(details, '$.gained') IS NOT NULL) ORDER BY id`).all().map((r) => ({ ...r, details: JSON.parse(r.details) }));
  const out = [];
  for (const [i, r] of rows.entries()) {
    if (r.kind !== 'death' || !r.details.carried) continue;
    const l = { dropped: r.details.carried, back: false, regained: 0 }; out.push(l);
    let left = 0; // actions after it came back that may pick things up
    for (const e of rows.slice(i + 1)) {
      if (e.kind === 'death' && e.details.carried) break;
      if (e.kind === 'death_place_visited' && e.details.x === Math.round(r.x) && e.details.y === Math.round(r.y) && e.details.z === Math.round(r.z)) { l.back = true; left = 8; }
      else if (left > 0 && e.kind === 'action_result') { left--; for (const [k, n] of Object.entries(e.details.gained)) if (l.dropped[k]) l.regained += Math.min(n, l.dropped[k]); }
    }
    l.regained = Math.min(l.regained, sum(l.dropped));
  }
  return out;
}

/** Where it woke after its last death, or null: the first place the log shows it at that is not where it died. */
export function wokeAt(log) {
  const r = log.db.prepare("SELECT id FROM events WHERE kind = 'respawned' ORDER BY id DESC LIMIT 1").get(); if (!r) return null;
  const died = log.db.prepare("SELECT x, z FROM events WHERE kind = 'death' AND id < ? AND x IS NOT NULL ORDER BY id DESC LIMIT 1").get(r.id);
  return log.db.prepare('SELECT x, y, z FROM events WHERE id > ? AND x IS NOT NULL ORDER BY id LIMIT 40').all(r.id).find((e) => !died || flat(e, died) > 8) ?? null;
}

const TWO_DAYS = 40; // minutes
/** How much of the last two days it only sat still, or null when that is little. @param {any} log */
export function satStill(log, now = Date.now()) {
  const from = new Date(now - TWO_DAYS * 60_000).toISOString();
  const { ms } = log.db.prepare("SELECT sum(json_extract(details, '$.ms')) ms FROM events WHERE kind = 'action_result' AND real_time > ? AND json_extract(details, '$.skill') IN ('wait', 'shelter')").get(from);
  const min = Math.min(TWO_DAYS, Math.round((ms ?? 0) / 60_000));
  const { bare } = log.db.prepare("SELECT sum(json_extract(details, '$.ms')) bare FROM events WHERE kind = 'action_result' AND real_time > ? AND json_extract(details, '$.skill') = 'wait' AND json_extract(details, '$.details.no_tool') = 1").get(from);
  const without = Math.round((bare ?? 0) / 60_000);
  return min >= 5 ? `Of the last ${TWO_DAYS} minutes, two whole days, it sat still for ${min}: waiting, or closed in until morning.${without >= 2 ? ` For ${without} of those it had nothing with it that breaks rock, so there was little it could do where it sat.` : ''}` : null;
}

const count = (o) => Object.entries(o ?? {}).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => `${v} ${k}`).join(', ');
const spot = (t) => `${t.block} at ${t.x} ${t.y} ${t.z}`;
/** What stands round its bed, as it last saw it (body/inhabitant/room.js), in words. Null when it has not looked. @param {any} h */
export function describeHome(h) {
  if (!h) return null;
  const at = `Its bed at ${h.x} ${h.y} ${h.z}`; const seen = h.mc_day != null ? `, as it saw it on day ${h.mc_day}` : '';
  if (h.gone) return `${at} is gone${seen}.`;
  const out = h.outside ?? []; const lid = h.over ? ` But ${h.over.name} at ${h.over.x} ${h.over.y} ${h.over.z} lies right on top of the bed: nobody can sleep in it until that block is gone.` : '';
  if (h.closed) {
    return [`${at} stands in a closed room${seen}: ${h.floor} blocks of floor, ${h.door ? 'with a door' : 'without a door, so it digs its way in and out'}, its walls of ${count(h.walls)}.${lid}`,
      h.inside?.length ? `In it stand ${h.inside.map(spot).join(', ')}.` : 'Nothing else stands in it.',
      out.length ? `Outside it stand ${out.map(spot).join(', ')}.` : ''].filter(Boolean).join(' ');
  }
  const sides = h.open_sides ?? [];
  const bare = out.filter((t) => !t.covered);
  return [`${at} stands in no closed room${seen}. ${h.roof ? 'There is something overhead' : 'There is no roof over it, only the sky'}, and ${sides.length === 4 ? 'there is no wall on any side' : sides.length ? `there is no wall to the ${sides.join(', ')}` : 'the walls round it have gaps'}: any creature can walk up to it.${lid}`,
    out.length ? `Round it stand ${out.map(spot).join(', ')}${bare.length ? `, ${bare.length === out.length ? 'all' : bare.length} of them under the open sky` : ''}.` : ''].filter(Boolean).join(' ');
}

/** What it stands to lose, in words. @param {{p:any, bed:any, places:object[], lost:object[], woke:any}} o */
export function describeStakes({ p, bed, places, lost: all, woke, chests = null, unopened = [] }) {
  const full = (chests ?? []).filter((c) => c.mine && sum(c.contents)); const left = {};
  for (const c of full) for (const [k, v] of Object.entries(c.contents)) left[k] = (left[k] ?? 0) + v;
  const kindsOf = (re) => Object.keys(left).some((k) => re.test(k)); const none = [[/_pickaxe$/, 'nothing that breaks rock'], [/_(sword|axe)$|bow$/, 'no weapon'], [EATS, 'nothing to eat']].filter(([re]) => !kindsOf(re)).map(([, w]) => w);
  const after = chests == null ? '' : full.length ? `After that it would own what lies in the chests it has filled itself: ${list(left)}${none.length ? `; ${none.join(', ')} among it` : ''}.` : 'After that it would own nothing at all: it has put nothing away in any chest.';
  const w = p?.where; const n = sum(p?.inventory); const kinds = Object.keys(p?.inventory ?? {}).length; const main = places[0];
  const wake = bed ?? woke; const from = (a) => (w?.x == null ? '' : `, ${Math.round(flat(a, w))} blocks from here${main ? ` and ${Math.round(flat(a, main))} blocks from the place where most of its work stands` : ''}`);
  const with_ = all.filter((l) => sum(l.dropped));
  return [
    `If it died now it would drop ${n ? `the ${n} things of ${kinds} kinds it carries` : 'nothing, for it carries nothing'}.`,
    bed ? `It would wake at its bed at ${bed.x} ${bed.y} ${bed.z}${from(bed)}, as long as the bed stands.`
      : `It would wake where everybody starts${wake ? `: last time near ${Math.round(wake.x)} ${Math.round(wake.y)} ${Math.round(wake.z)}${from(wake)}` : ''}.`,
    with_.length ? `It has died ${all.length} times. ${with_.length} times it dropped things: ${with_.filter((l) => l.back).length} times it got back to the spot, ${with_.filter((l) => l.regained).length} times it got something back, ${sum(with_.map((l) => l.regained))} of ${sum(with_.map((l) => sum(l.dropped)))} things in all.` : (all.length ? `It has died ${all.length} times.` : ''),
    after,
    unopened.length ? `By its bed stand${unopened.length > 1 ? '' : 's'} ${unopened.map((c) => `a ${c.block} at ${c.x} ${c.y} ${c.z}`).join(', ')} that it has never opened.` : '',
  ].filter(Boolean).join(' ');
}
