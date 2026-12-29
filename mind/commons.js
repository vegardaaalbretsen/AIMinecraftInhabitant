// What is for everybody who lives here: a mine, a way, a bridge, a store that somebody has said is ours. It is shared as
// people share it, by saying so in the chat; whoever hears it knows it from then on, as something told and not seen.
// Nothing here says what should be shared, or that anything should (rule 1).
const NEAR = 6; // blocks: told again this close, it is the same place
const clean = (s, n) => String(s ?? '').replace(/["\s]+/g, ' ').trim().slice(0, n);

export const SHARE = {
  name: 'share_place', timeout_s: 30, retry_when: ['time'], args: { what: 'string', name: 'string', x: 'number', y: 'number', z: 'number', about: 'string?' },
  description: 'Tell everybody in the chat that a place is for all who live here, and where it is, so that they know it and can use it, go on with it and look after it too: what is the kind of place in a word or two (mine, path, bridge, store, field, pen ...), name is what it is called, x y z is where one goes in or where it begins, about is what one has to know to use it: where it leads, where work goes on, what lies there. Only what is there already and is its own to share, or what several have agreed on.',
};

const LINE = /\bour ([a-z][a-z ]{1,30}?)(?:,? "([^"]{1,60})",?)? is at (-?\d{1,6}) (-?\d{1,4}) (-?\d{1,6})(?:[.:;,]\s*(.*))?$/i;
/** How it is said. The words are put together by code, so that the numbers are right. */
export const shareLine = (p) => `Our ${clean(p.what, 30).toLowerCase()}, "${clean(p.name, 40)}", is at ${Math.round(p.x)} ${Math.round(p.y)} ${Math.round(p.z)}. ${clean(p.about, 110)}`.trim();
/** A place told in a line, or null. A person may say it too: "our mine is at 8 98 10". */
export function toldIn(text) {
  const m = LINE.exec(String(text)); if (!m || /\?\s*$/.test(text)) return null;
  return { what: m[1].toLowerCase().trim(), name: m[2] ?? `our ${m[1].toLowerCase().trim()}`, x: +m[3], y: +m[4], z: +m[5], about: clean(m[6], 200) };
}

/** What stands in the way of sharing it, or null. */
export function shareProblem(log, a) {
  if (!a?.what?.trim() || !a?.name?.trim()) return 'what kind of place it is, and its name';
  if (![a.x, a.y, a.z].every(Number.isFinite)) return 'where it is, as x y z';
  const same = commons(log).find((c) => c.name.toLowerCase() === clean(a.name, 40).toLowerCase() && Math.hypot(c.x - a.x, c.z - a.z) <= NEAR && c.about === clean(a.about, 110));
  return same ? `something new to say of it: everybody was told of "${same.name}" on day ${same.day}` : null;
}

/** Every place that is for all, the newest word on each. */
export function commons(log) {
  const out = [];
  for (const r of log.db.prepare("SELECT id, mc_day, kind, details FROM events WHERE kind IN ('place_shared', 'place_told') ORDER BY id DESC").all()) {
    const d = JSON.parse(r.details); if (out.some((o) => o.name.toLowerCase() === d.name.toLowerCase() || (o.what === d.what && Math.hypot(o.x - d.x, o.z - d.z) <= NEAR && Math.abs(o.y - d.y) <= NEAR))) continue;
    out.push({ ...d, day: r.mc_day, from: r.kind === 'place_told' ? d.from : null, id: r.id });
  }
  return out;
}

/** In words, with how it stands when each has its own of a thing. @param {any} log @param {any} where @param {(n:string)=>string} called @param {{under:number, blocks:number}[]} holes its own diggings */
export function describeCommons(log, where, called = (n) => n, holes = []) {
  const all = commons(log); const far = (c) => (where?.x == null ? '' : `, ${Math.round(Math.hypot(c.x - where.x, c.z - where.z))} blocks from here`);
  const lines = all.slice(0, 12).map((c) => `- for everybody who lives here: the ${c.what} "${c.name}", at ${c.x} ${c.y} ${c.z}${far(c)}, ${c.from ? `told by ${called(c.from)}` : 'shared by itself'} on day ${c.day}${c.about ? `: ${c.about}` : ''}. It may use it and go on with it as with its own.`);
  if (!all.some((c) => /mine|quarry|shaft/.test(c.what)) && holes.filter((h) => h.under >= 20).length > 1) lines.push(`- ${holes.filter((h) => h.under >= 20).length} separate holes of its own go into the ground, and nobody who lives here has told of a mine that is for all.`);
  return lines;
}

/** How people who live close together have it, counted: known to every person, and to nobody here. */
export const NEIGHBOURS = 'Who live close together save themselves much by sharing: one mine with one lit stair, wide enough for two, that everybody goes on with from its deepest end, costs one descent and not one for each of them every day, and leaves one hole in the hillside instead of ten; a path between doors, mine, field and water is walked a hundred times, without a jump or a fall on it and lit at night, and a bridge spares the swim each time. Such things are agreed in the chat: who does which part, and then everybody is told where it is. A hillside cut open for a few stones stays cut open: stone taken from inside the mine leaves no mark.';
