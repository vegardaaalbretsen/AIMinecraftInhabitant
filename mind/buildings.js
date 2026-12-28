// What it has built, and what came of it: facts from the log. A building that nobody sleeps or works in is told as
// just that. What to make of it is for whoever decides.
const RIGHT = { north: [-1, 0], south: [1, 0], east: [0, -1], west: [0, 1] }; const BACK = { north: [0, 1], south: [0, -1], east: [-1, 0], west: [1, 0] };
const USES = { store: 'put things away', take: 'taken things out', smelt: 'smelted', craft: 'crafted', cook: 'cooked' };

/** How far a footprint reaches across and back. */
const spread = (f) => (Array.isArray(f.rows) ? [Math.max(...f.rows.map((r) => String(r).trimEnd().length)), f.rows.length] : [f.width ?? f.diameter, f.depth ?? f.diameter]);

/** The ground a design with rooms covers, or null. */
export function groundOf({ design: d, x, y, z, facing }) {
  const f = d?.footprint; if (!['building', 'room_underground'].includes(d?.kind) || !f || !RIGHT[facing]) return null;
  const [fw, fl] = spread(f); const w = fw - 1; const l = fl - 1; if (!(w > 0 && l > 0)) return null;
  const [rx, rz] = RIGHT[facing]; const [bx, bz] = BACK[facing]; const xs = [x, x + rx * w + bx * l]; const zs = [z, z + rz * w + bz * l];
  const y0 = d.kind === 'building' ? y : y - d.depth; const high = d.kind === 'building' ? (d.floors ?? 1) * ((d.wall_height ?? 3) + 1) : d.height;
  return { x: [Math.min(...xs), Math.max(...xs)], y: [y0, y0 + high + 1], z: [Math.min(...zs), Math.max(...zs)] };
}
const within = (g, e) => e.x != null && Math.floor(e.x) >= g.x[0] && Math.floor(e.x) <= g.x[1] && Math.floor(e.z) >= g.z[0] && Math.floor(e.z) <= g.z[1] && e.y >= g.y[0] - 0.5 && e.y <= g.y[1] + 1;
const cells = (g) => (g.x[1] - g.x[0] + 1) * (g.z[1] - g.z[0] + 1);
const shared = (a, b) => Math.max(0, Math.min(a.x[1], b.x[1]) - Math.max(a.x[0], b.x[0]) + 1) * Math.max(0, Math.min(a.z[1], b.z[1]) - Math.max(a.z[0], b.z[0]) + 1);

/** Every building it has worked on, oldest first. One that was drawn again on the same ground is one building. */
export function buildings(log) {
  const placed = new Map(log.db.prepare("SELECT json_extract(details, '$.build_id') b, count(*) n FROM events WHERE kind = 'block_placed' AND json_extract(details, '$.build_id') IS NOT NULL GROUP BY 1").all().map((r) => [r.b, r.n]));
  const out = []; let day = 0;
  for (const r of log.db.prepare("SELECT id, cause_id, mc_day, details FROM events WHERE kind = 'action_result' AND json_extract(details, '$.skill') = 'build' ORDER BY id").all()) {
    const d = JSON.parse(r.details); day = Math.max(day, r.mc_day ?? 0); const n = placed.get(r.cause_id) ?? 0; const g = groundOf(d.args ?? {}); if (!g || !(n || d.ok)) continue;
    let b = out.find((o) => shared(o.ground, g) * 2 > Math.min(cells(o.ground), cells(g)));
    if (!b) out.push(b = { since: day, blocks: 0, ms: 0, done: null });
    Object.assign(b, { ground: g, design: d.args.design, purpose: d.args.design.purpose ?? null, blocks: b.blocks + n, ids: [...(b.ids ?? []), r.cause_id], ms: b.ms + (n ? d.ms ?? 0 : 0) }); if (d.ok) b.done = { id: r.id, day };
  }
  if (!out.length) return out;
  const used = log.db.prepare(`SELECT id, x, y, z, kind, json_extract(details, '$.skill') skill FROM events WHERE kind = 'slept' OR (kind = 'action_result' AND json_extract(details, '$.ok') = 1
    AND json_extract(details, '$.skill') IN (${Object.keys(USES).map(() => '?').join()}))`).all(...Object.keys(USES));
  for (const b of out) { const here = b.done ? used.filter((e) => e.id > b.done.id && within(b.ground, e)) : []; b.nights = here.filter((e) => e.kind === 'slept').length; b.other = [...new Set(here.filter((e) => e.kind !== 'slept').map((e) => USES[e.skill]))]; }
  return out;
}

const size = (d) => { const [w, l] = spread(d.footprint); return `${w} by ${l}, ${d.kind === 'building' ? `${d.floors ?? 1} floor(s), its walls included` : 'under ground'}`; };
/** @param {ReturnType<typeof buildings>} all */
export function describeBuildings(all) {
  if (!all?.length) return null;
  const lines = all.slice(-8).map((b) => `- ${size(b.design)}, at x ${b.ground.x[0]} to ${b.ground.x[1]}, y ${b.ground.y[0]}, z ${b.ground.z[0]} to ${b.ground.z[1]}${b.purpose ? `, meant as "${b.purpose}"` : ''}: begun on day ${b.since}, ${b.blocks} blocks placed. ${!b.done ? 'It was never finished.'
    : `Finished on day ${b.done.day}. Since then it has slept in it ${b.nights} time(s)${b.other.length ? ` and has ${b.other.join(', ')} in it` : ' and has done nothing else in it'}.`}`);
  const n = all.reduce((s, b) => s + b.blocks, 0); const ms = all.reduce((s, b) => s + b.ms, 0);
  return `${lines.join('\n')}${ms > 60_000 && n > 50 ? `\nPlacing all ${n} blocks of these took ${Math.round(ms / 60_000)} minutes of work in all, about ${Math.max(1, Math.round(n / (ms / 60_000)))} blocks a minute.` : ''}`;
}

/**
 * What of its own buildings a design would take away, in words, or null. A finished one was half torn down for the same
 * one drawn the other way round, and all it had been told was that 94 blocks stood in the way.
 * @param {number[][]} gone the blocks that would be cleared
 */
export function tornDown(log, all, gone) {
  const lost = ownAmong(log, all, gone); if (!lost.length) return null;
  return lost.map(({ b, n }) => `${n} of those are blocks of what it built there itself: ${size(b.design)}, at x ${b.ground.x[0]} to ${b.ground.x[1]} and z ${b.ground.z[0]} to ${b.ground.z[1]}${b.done ? `, finished on day ${b.done.day}` : ', not finished'}. This design TEARS THAT DOWN so far as it is in the way`).join('. ') + '. To go on with what stands, or to change it, keep its corner, its size and the way its front looks.';
}

/** Which of these spots hold blocks of its own buildings: how many of each. @param {number[][]} gone @returns {{b:any, n:number}[]} */
export function ownAmong(log, all, gone) {
  if (!gone?.length || !all?.length) return [];
  const spots = new Set(gone.map((g) => g.join())); const lost = new Map();
  for (const r of log.db.prepare("SELECT DISTINCT json_extract(details, '$.build_id') b, json_extract(details, '$.x') x, json_extract(details, '$.y') y, json_extract(details, '$.z') z FROM events WHERE kind = 'block_placed' AND json_extract(details, '$.build_id') IS NOT NULL").all()) {
    const k = `${r.x},${r.y},${r.z}`; if (!spots.has(k)) continue; spots.delete(k); const b = all.find((o) => o.ids.includes(r.b)); if (b) lost.set(b, (lost.get(b) ?? 0) + 1);
  }
  return [...lost].map(([b, n]) => ({ b, n }));
}
/** What it has just torn down of its own, for the log. */
export const lostWords = (b, n) => `${n} blocks of ${b.done ? 'the finished' : 'the unfinished'} building of ${size(b.design)}, at x ${b.ground.x[0]} to ${b.ground.x[1]}, z ${b.ground.z[0]} to ${b.ground.z[1]}`;
