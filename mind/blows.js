// What fights have cost it, from its own log: what a blow of each creature takes, how many more it could take now, how
// often one of them has killed it, and how its own fights ended. Any player knows this of their own life. The mind
// chose to fight a skeleton at 16 health that had killed it five times before, and was never told either number.

const LAST = 12; // blows of one kind that count: older ones fell on other armour
const AFTER_MS = 15_000;
const plain = (s) => String(s).replace(/_/g, ' ');
const median = (l) => { const s = [...l].sort((a, b) => a - b); return s[Math.floor((s.length - 1) / 2)]; };

/** @param {any} log @returns {{by:Record<string,{blow:number, most:number, killed:number, day:number|null}>, fights:{won:number, hurt:number}}} */
export function blows(log) {
  const by = {}; const taken = {};
  // the rest of a deadly blow is reported once more after waking with full health: that is no blow of its own
  for (const r of log.db.prepare("SELECT json_extract(details, '$.by') c, json_extract(details, '$.amount') a, json_extract(details, '$.health') h FROM events WHERE kind = 'damaged' AND json_extract(details, '$.by') IS NOT NULL ORDER BY id DESC LIMIT 400").all()) {
    if (r.h < 20 && r.a >= 1 && (taken[r.c] ??= []).length < LAST) taken[r.c].push(r.a);
  }
  // a blast hurts by how near it is: the far ones say nothing about standing beside it
  for (const [c, l] of Object.entries(taken)) if (l.length) by[c] = { blow: c === 'creeper' ? Math.max(...l) : median(l), most: Math.max(...l), killed: 0, day: null };
  for (const r of log.db.prepare("SELECT mc_day d, json_extract(details, '$.message') m FROM events WHERE kind = 'death' AND json_extract(details, '$.message') IS NOT NULL ORDER BY id").all()) {
    const c = r.m.match(/ by (?:an? )?([A-Z][A-Za-z ]*?)(?: using .*)?$/)?.[1]?.toLowerCase().replace(/ /g, '_');
    if (c && by[c]) { by[c].killed++; by[c].day = r.d; }
  }
  const fights = { won: 0, hurt: 0, died: 0 };
  const died = log.db.prepare("SELECT real_time t FROM events WHERE kind = 'death' AND json_extract(details, '$.message') IS NOT NULL").all().map((r) => Date.parse(r.t));
  for (const r of log.db.prepare("SELECT real_time t, json_extract(details, '$.ms') ms, json_extract(details, '$.ok') ok, json_extract(details, '$.message') m FROM events WHERE kind = 'action_result' AND json_extract(details, '$.skill') = 'defend'").all()) {
    const end = Date.parse(r.t); const from = end - (r.ms ?? 0);
    if (died.some((t) => t >= from && t <= end + AFTER_MS)) fights.died++; // also when it had broken off, and did not get away
    else if (r.ok) fights.won++; else if (/too hurt|badly hurt/.test(r.m ?? '')) fights.hurt++;
  }
  return { by, fights };
}

/** In words, for the creatures in sight, or for those that hurt it most when none is. @param {{by:any, fights:any}} b @param {any} p */
export function describeBlows(b, p) {
  const health = p?.health; if (health == null) return null;
  const seen = [...new Set((p.entities ?? []).filter((e) => e.hostile).map((e) => e.name))];
  const known = Object.keys(b.by); if (!known.length && !seen.length) return null;
  const which = seen.length ? seen : known.sort((x, y) => b.by[y].killed - b.by[x].killed).slice(0, 3);
  const lines = which.map((c) => {
    const x = b.by[c]; if (!x) return `- ${plain(c)}: none has ever hurt it, so it does not know.`;
    const n = Math.max(1, Math.ceil(health / x.blow));
    return `- ${plain(c)}: a ${c === 'creeper' ? 'blast' : 'blow'} takes about ${Math.round(x.blow)}, up to ${Math.round(x.most)}. With the ${Math.round(health)} health it has now, ${n === 1 ? 'ONE more would kill it' : x.most >= health ? `ONE at its worst would kill it, or ${n} ordinary ones` : `${n} would kill it`}.${x.killed ? ` One has killed it ${x.killed} time${x.killed > 1 ? 's' : ''}${x.day != null ? `, last on day ${x.day}` : ''}.` : ''}`;
  });
  const many = (p.entities ?? []).filter((e) => e.hostile).length;
  return [...lines, ...(many > 1 ? [`${many} hostile creatures are in sight, and they strike at the same time.`] : []),
    ...(b.fights.won + b.fights.hurt + b.fights.died ? [`Of the fights it chose, it won ${b.fights.won}, broke off ${b.fights.hurt} badly hurt and died in or right after ${b.fights.died}.`] : [])].join('\n');
}
