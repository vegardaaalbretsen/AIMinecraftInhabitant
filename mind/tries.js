// What it has tried again and again without getting anywhere, counted from its own log. Each failure was told by itself,
// so nobody knew that it was the twenty-ninth: anybody who does a thing with their own hands knows that. It says how
// often and why, never what to do instead.
const DAYS = 2; const OFTEN = 5;
const NOT_ITS_OWN = new Set(['body_gone', 'stopped']); // cut off from outside, no try

/** Why a try failed, short and without its place, so that the same reason counts as the same. */
export function whyNot(x) {
  const by = x.details?.by ? String(x.details.by).replace(/^mode:/, '').replace(/_/g, ' ') : null;
  if (x.reason === 'interrupted') return by && !/^action/.test(by) ? `broken off by the ${by} reflex` : null;
  const said = x.details?.ended ?? x.missing?.[0] ?? String(x.message ?? '').trim().split('\n').at(-1) ?? '';
  return (x.reason === 'needs_missing' ? 'lacking: ' : '') + String(said).split(/[:(;]| at -?\d|, \d+ deep|, as high/)[0].replace(/-?\d+(\.\d+)?/g, '#').replace(/\s+/g, ' ').trim().slice(0, 90) || String(x.reason ?? 'no reason known').replace(/_/g, ' ');
}

/** @param {any} log @param {{mc_day?:number}} where @returns {{skill:string, tries:number, ok:number, why:[string, number][], places:number, about:{x:number,z:number}|null, days:number}[]} */
export function inVain(log, where) {
  const from = (where?.mc_day ?? 0) - DAYS + 1; const by = {};
  for (const r of log.db.prepare("SELECT mc_day, x, z, details FROM events WHERE kind = 'action_result' AND mc_day >= ? ORDER BY id").all(from)) {
    const d = JSON.parse(r.details); if (!d.skill || NOT_ITS_OWN.has(d.reason)) continue; const why = d.ok ? null : whyNot(d); if (!d.ok && !why) continue;
    const s = (by[d.skill] ??= { skill: d.skill, tries: 0, ok: 0, reasons: {}, spots: [], since: 0 }); s.tries++;
    if (d.ok) { s.ok++; s.since = 0; continue; } // what counts is how it went since it last worked
    s.since++; s.reasons[why] = (s.reasons[why] ?? 0) + 1; if (r.x != null) s.spots.push([r.x, r.z]);
  }
  return Object.values(by).filter((s) => s.tries - s.ok >= OFTEN && s.ok / s.tries < 0.35).sort((a, b) => (b.tries - b.ok) - (a.tries - a.ok)).slice(0, 4).map((s) => {
    const mid = s.spots.length ? { x: Math.round(s.spots.reduce((t, p) => t + p[0], 0) / s.spots.length), z: Math.round(s.spots.reduce((t, p) => t + p[1], 0) / s.spots.length) } : null;
    return { skill: s.skill, tries: s.tries, ok: s.ok, why: Object.entries(s.reasons).sort((a, b) => b[1] - a[1]).slice(0, 3), about: mid, within: mid ? Math.round(Math.max(...s.spots.map((p) => Math.hypot(p[0] - mid.x, p[1] - mid.z)))) : null };
  });
}

/** In words, or null when nothing keeps failing. */
export function describeInVain(list) {
  if (!list.length) return null;
  return `What it has tried over and over, yesterday and today, and what came of it:\n${list.map((s) => `- ${s.skill}: ${s.tries} times, and it worked ${s.ok === 0 ? 'NOT ONCE' : `${s.ok} time${s.ok > 1 ? 's' : ''}`}: ${s.why.map(([w, n]) => `${w} (${n} times)`).join('; ')}${s.about && s.within <= 60 ? `. All within ${Math.max(1, s.within)} blocks of x ${s.about.x}, z ${s.about.z}` : ''}.`).join('\n')}`;
}
