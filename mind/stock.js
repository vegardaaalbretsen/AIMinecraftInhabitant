// Taking stock of itself. Whoever lives somewhere sees one morning that the hill behind the house is torn up, or that the
// whole of yesterday went by in waiting. These minds saw what was wrong and forgot it at the next look, and of their own
// days they knew only how long they had sat still. Here is what they did and what they saw, as it was. What it is worth
// to them, and whether anything follows from it, is not said here.
import { EYE } from './looking.js';

const DOING = { sleep: 'sleeping', wait: 'waiting', shelter: 'closing itself in', build: 'building', mend: 'mending', make_way: 'laying paths', dig_way: 'digging', prospect: 'digging', quarry: 'digging', dig: 'digging', collect: 'gathering', get: 'getting hold of things', craft: 'crafting and smelting', smelt: 'crafting and smelting', store: 'at its chests', take: 'at its chests', look_in: 'at its chests', go_to: 'walking', follow: 'walking', search: 'looking for things', look_around: 'looking for things', hunt: 'getting food', fish: 'getting food', harvest: 'getting food', sow: 'getting food', breed: 'getting food', take_down: 'clearing away', clear_site: 'clearing away', fight: 'fighting and fleeing', defend: 'fighting and fleeing', flee: 'fighting and fleeing' };

/** What the last three days went into, by the clock. Null before there is enough to tell. */
export function describeDays(log, day) {
  if (day == null) return null; const by = {}; let all = 0; let failed = 0;
  for (const r of log.db.prepare("SELECT json_extract(details, '$.skill') s, json_extract(details, '$.ok') ok, json_extract(details, '$.ms') ms FROM events WHERE kind = 'action_result' AND mc_day >= ?").all(day - 2)) { const m = (r.ms ?? 0) / 60_000; const w = DOING[r.s] ?? 'other things'; by[w] = (by[w] ?? 0) + m; all += m; if (!r.ok) failed += m; }
  if (all < 6) return null; const n = (k) => log.db.prepare('SELECT count(*) n FROM events WHERE kind = ? AND mc_day >= ?').get(k, day - 2).n;
  const parts = Object.entries(by).sort((a, b) => b[1] - a[1]).filter(([, m]) => m >= 0.5).slice(0, 8).map(([w, m]) => `${Math.round(m) || 1} ${w}`).join(', ');
  return `The last three days, today with them, in minutes of doing: ${parts}. ${Math.round(failed)} of these ${Math.round(all)} went into things that did not come off. In that time it put ${n('block_placed')} blocks into what it builds and finished ${n('project_finished')} projects.`;
}

/** The last look at each place, the newest first, with how many looks in a row it was not content. */
export function looks(log, apart = 16) {
  const out = [];
  for (const r of log.db.prepare("SELECT mc_day, details FROM events WHERE kind = 'looked_at' ORDER BY id DESC LIMIT 60").all()) {
    const d = JSON.parse(r.details); if (d.eye !== EYE) continue; const o = out.find((x) => Math.hypot(x.at.x - d.at.x, x.at.z - d.at.z) <= apart && !!x.whole === !!d.whole);
    if (!o) out.push({ ...d, day: r.mc_day, times: d.content ? 0 : 1, since: r.mc_day, over: !!d.content }); else if (!o.over) { if (d.content) o.over = true; else { o.times++; o.since = r.mc_day; } }
  }
  return out;
}

/** What it saw was wrong and has not seen put right: kept until it looks there again. The places it looked at last are told in full elsewhere. */
export function describeSore(log, skip = 2) {
  const l = looks(log); const recent = new Set(l.slice(0, skip)); const lines = [];
  for (const o of l) {
    if (o.content || (!o.wrong?.length && !o.would_change)) continue; const again = o.times > 1 ? `It has not been content with it since day ${o.since}, ${o.times} looks in a row.` : ''; if (recent.has(o)) { if (again) lines.push(`- around ${o.at.x} ${o.at.y} ${o.at.z}: ${again}`); continue; }
    lines.push(`- around ${o.at.x} ${o.at.y} ${o.at.z}, on day ${o.day}: ${(o.wrong ?? []).map((w) => w.what).slice(0, 4).join('; ')}${o.would_change ? `. It would have changed: ${o.would_change}` : ''}. ${again}`.trim());
  }
  const over = l.find((o) => o.whole); const when = over ? `It last looked over a whole place of its own, as one place, on day ${over.day}.` : null;
  if (when) lines.push(`- ${when}`);
  return lines.length ? `What its own eyes found wrong, and it has not seen put right since:\n${lines.slice(0, 6).join('\n')}` : null;
}
