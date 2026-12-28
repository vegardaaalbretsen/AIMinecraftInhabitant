// The buildings one person has drawn, for the board: the wish, and every block of the drawing, so that it can be looked
// at from all sides. Read from the log, which holds every drawing there ever was. Nothing here writes.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { compile } from '../../body/inhabitant/build/compile.js';
import { blockInfo } from '../../body/inhabitant/build/info.js';

const MOST = 12;
let info = null;

/** The blocks of a design as [across, up, back, number of the kind], and the kinds. */
export function blocksOf(design, version = '1.21.11') {
  info ??= blockInfo(version);
  const p = compile(design, { x: 0, y: 0, z: 0, facing: 'north' }, info); const kinds = []; const number = new Map(); const blocks = [];
  for (const b of p.blocks ?? []) { if (!number.has(b.block)) { number.set(b.block, kinds.length); kinds.push({ name: b.block, count: 0 }); } const n = number.get(b.block); if (!b.auto) kinds[n].count++; blocks.push([-b.x, b.y, b.z, n]); }
  return { kinds, blocks, open: p.questions ?? [] };
}

/** A drawing that was never finished shows as much as can be drawn of it: without what stands in it, then without its windows. */
function shown(design) {
  const r = blocksOf(design); if (r.blocks.length) return r;
  for (const [less, words] of [[{ contents: [] }, 'what stands in it'], [{ openings: (design.openings ?? []).filter((o) => o.type === 'door') }, 'its windows'], [{ contents: [], openings: (design.openings ?? []).filter((o) => o.type === 'door') }, 'its windows and what stands in it'], [{ contents: [], openings: [], details: [] }, 'its openings, details and what stands in it']]) {
    const t = blocksOf({ ...design, ...less }); if (t.blocks.length) return { ...t, open: r.open, without: words };
  }
  return r;
}

const same = (d) => JSON.stringify(d);

/** @param {{dataDir:string}} life newest first; `now` is the one its plan builds from */
export function plansOf(life) {
  const file = path.join(life.dataDir, 'life.db'); if (!existsSync(file)) return { plans: [] };
  let m = null; try { m = JSON.parse(readFileSync(path.join(life.dataDir, 'mind.json'), 'utf8')); } catch { /* not lived yet */ }
  const db = new DatabaseSync(file, { readOnly: true }); const found = new Map();
  try {
    const drawn = db.prepare("SELECT id, kind, real_time, mc_day, details FROM events WHERE kind IN ('design_drawn', 'plan_set') AND json_type(details, '$.design') = 'object' ORDER BY id DESC"); // the statement has to live as long as it is read from
    for (const e of drawn.iterate()) {
      const d = JSON.parse(e.details); const site = e.kind === 'plan_set' ? d.design : d; const design = site.design ?? null; if (!design) continue;
      const k = same(design); const old = found.get(k);
      if (old) { old.wish ??= d.wish ?? null; old.at = e.real_time; old.day = e.mc_day; continue; }
      if (found.size >= MOST) continue;
      found.set(k, { id: e.id, at: e.real_time, day: e.mc_day, wish: d.wish ?? site.wish ?? null, purpose: design.purpose ?? design.kind ?? null, place: site.x == null ? null : { x: site.x, y: site.y, z: site.z, facing: site.facing }, design });
    }
  } finally { db.close(); }
  const now = m?.plan?.design ? same(m.plan.design.design ?? m.plan.design) : null;
  return { plans: [...found].map(([k, { design, ...p }]) => { let r; try { r = shown(design); } catch (e) { r = { kinds: [], blocks: [], open: [`This drawing cannot be shown: ${e.message}`] }; } return { ...p, now: k === now, ...r }; }).sort((a, b) => Number(b.now) - Number(a.now) || b.id - a.id) };
}
