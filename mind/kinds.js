// What sort of place each of its places is, and what everybody knows about such a place. A list of holes and coordinates
// told nobody that the walls round the bed are a home: one broke his own to get in, and walled up a cell inside it.
//
// This is common sense about places that ARE there. It says nothing of having one, or of wanting one: that stays the
// character's own (rule 1). A sort of place it has none of is not mentioned.
import { diggings, namedPlaces } from './places.js';
import { buildings } from './buildings.js';

export const PLACE_KINDS = {
  home: 'where it sleeps, keeps its things, comes back to and spends the nights. In and out is by the door. A home is kept whole: its walls are not broken to get through, no cell is closed off inside it, for it IS the shelter, and when a block of it is gone, that is mended',
  camp: 'where a bed stands and no house round it: a place for a night. A house has its bed in the room it lives in, on ground one walks to and in by a door; a bed that is moved into the house is slept in there every night, and the way home is short',
  mine: 'where stone and ore come from. Work goes on from where it stopped, deeper or further on, so that one mine grows; its stairs and its light are there already. Each new way down beside it is as much digging again for the same stone, and one more hole in the land',
  farm: 'where food grows. What is sown ripens by itself in one to three days, is taken in and sown again; the tilled ground is not walked over, dug up or built on',
  pen: 'where animals are kept behind a fence. The gate is shut behind one, and two of a kind that are fed make a young one',
  store: 'where things are kept away from home: what lies in the chests there is its own and counts as had',
  workplace: 'where a table, a furnace or the like stands ready, so that no new one need be made near by',
  other: '',
};
const MINE_FROM = 40; // blocks dug under the ground: less is a cellar or a hole for a night
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z); const at = (p) => `${Math.round(p.x)} ${Math.round(p.y)} ${Math.round(p.z)}`;
const inside = (g, p, by = 1) => !!g && ['x', 'y', 'z'].every((k) => p[k] >= g[k][0] - by && p[k] <= g[k][1] + by);
const mid = (g) => ({ x: (g.x[0] + g.x[1]) / 2, y: g.y[0], z: (g.z[0] + g.z[1]) / 2 });

/** Its places by sort, from what it has done; a name it gave goes with the place it was given to. @param {any} log @param {{bed?:any, bedGone?:boolean}} o */
export function placesByKind(log, { bed = null, bedGone = false } = {}) {
  const names = namedPlaces(log); const out = []; const built = buildings(log).filter((b) => b.blocks >= 20);
  const say = (kind) => names.find((n) => n.kind === kind);
  // home: what it calls so, else the building it sleeps in, else the one it has put most into, else its bed
  const called = say('home'); const spot = called ?? (bed && !bedGone ? bed : null);
  const house = (spot && built.find((b) => inside(b.ground, spot, 6))) ?? (called ? null : built.sort((a, b) => b.blocks - a.blocks)[0]) ?? null;
  const slept = !!bed && !bedGone; const inIt = slept && (house ? inside(house.ground, bed, 2) : !!called && flat(called, bed) <= 8);
  if (house || called) out.push({ kind: 'home', name: called?.name ?? null, ...(house ? mid(house.ground) : spot), ground: house?.ground ?? null, finished: house ? !!house.done : null, bed: inIt });
  if (slept && !inIt) out.push({ kind: 'camp', name: null, x: bed.x, y: bed.y, z: bed.z, bed: true });
  const holes = diggings(log).filter((h) => h.under * 2 >= h.blocks && h.blocks >= MINE_FROM && !(house && ['x', 'z'].every((k) => h[k][0] >= house.ground[k][0] - 4 && h[k][1] <= house.ground[k][1] + 4) && h.deep.y >= house.ground.y[0] - 8)); // a cellar is a part of the house
  const mines = holes.map((h) => ({ kind: 'mine', name: names.find((n) => n.kind === 'mine' && (inside(h, n, 6) || flat(h.to, n) <= 6))?.name ?? null, x: h.deep.x, y: h.deep.y, z: h.deep.z, from: h.from, blocks: h.blocks }));
  out.push(...mines.sort((a, b) => !!b.name - !!a.name || b.blocks - a.blocks).slice(0, 3));
  for (const r of log.db.prepare("SELECT details FROM events WHERE kind = 'action_result' AND json_extract(details, '$.ok') = 1 AND json_extract(details, '$.skill') IN ('sow', 'lure', 'bring') ORDER BY id").all()) {
    const { skill, args: a } = JSON.parse(r.details); if (![a?.x, a?.y, a?.z].every(Number.isFinite)) continue; const kind = skill === 'sow' ? 'farm' : 'pen';
    if (!out.some((o) => o.kind === kind && flat(o, a) <= 16)) out.push({ kind, name: names.find((n) => n.kind === kind && flat(n, a) <= 16)?.name ?? null, x: a.x, y: a.y, z: a.z, what: a.seed ?? a.animal ?? null });
  }
  for (const n of names) if (n.kind && n.kind !== 'other' && !out.some((o) => o.name === n.name || (o.kind === n.kind && flat(o, n) <= 16)) && n.kind !== 'home') out.push({ kind: n.kind, name: n.name, x: n.x, y: n.y, z: n.z, use: n.use });
  return out;
}

/** In words: each sort once with what everybody knows of it, and under it the places of that sort. */
export function describeKinds(places, where) {
  const far = (o) => (where?.x == null ? '' : o.ground && inside(o.ground, where, 0) ? ', and it is in it now' : `, ${Math.round(flat(o, where))} blocks from here`);
  const lines = []; for (const kind of Object.keys(PLACE_KINDS)) {
    const own = places.filter((o) => o.kind === kind); if (!own.length) continue;
    lines.push(`${kind.toUpperCase()}: ${PLACE_KINDS[kind]}.`, ...own.map((o) => `- ${o.name ? `"${o.name}", ` : ''}${o.ground ? `x ${o.ground.x.join(' to ')}, y ${o.ground.y[0]}, z ${o.ground.z.join(' to ')}` : `at ${at(o)}`}${far(o)}${kind === 'home' ? `${o.finished === false ? '; not finished yet' : ''}${o.bed ? '' : '; no bed stands in it now'}` : ''}${o.blocks ? `; about ${o.blocks} blocks dug so far${o.from ? `, its way in at ${at(o.from)}` : ''}, and that is its deepest end, where work goes on` : ''}${o.what ? `; ${o.what}` : ''}${o.use ? `: ${o.use}` : ''}`));
  }
  return lines.join('\n');
}
