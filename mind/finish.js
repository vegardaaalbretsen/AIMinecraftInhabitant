// Finish tests: how the game shows that a project is done (rule 5: success comes from the game state).
// The Director writes one with each project. These kinds are a vocabulary of what can be checked,
// never a list of things to want: they name no item, block or place.

export const FINISH_KINDS = {
  has_item: { args: { item: 'string', count: 'number' }, says: 'it carries at least <count> of <item>' },
  owns_item: { args: { item: 'string', count: 'number' }, says: 'it has at least <count> of <item>, counting what it carries and what it has put in chests, together. wool, bed, log, planks, door and the like count every colour and wood of it' },
  stored: { args: { item: 'string', count: 'number' }, says: 'at least <count> of <item> lie in its chests, as it last saw them. What it still carries does not count: this is the test for putting something away, which owns_item cannot show' },
  materials_ready: { args: {}, says: 'it has, carried and in its chests together, everything the design still takes; what stands already counts (only with a design)' },
  site_ready: { args: {}, says: 'the plot for the design, and two blocks round it, is bare and level: no tree, pillar or loose block on it and no hole in it (only with a design)' },
  stands: { args: { count: 'number' }, says: 'at least <count> blocks of the design stand in the world, in their place (only with a design)' },
  built: { args: {}, says: 'every block of the design stands in the world, in its place (only with a design)' },
  at_place: { args: { x: 'number', y: 'number', z: 'number', radius: 'number' }, says: 'it stands within <radius> blocks of x y z' },
  block_near: { args: { block: 'string', x: 'number', y: 'number', z: 'number', radius: 'number' }, says: 'one single <block> is in sight within <radius> blocks of x y z. It shows one block and nothing more, so it cannot show that a larger work is done' },
  closed_room: { args: {}, says: 'its bed stands in a room that is whole: a roof over all of it, walls without a gap, and a door.' },
  health_at_least: { args: { count: 'number' }, says: 'its health is at least <count> of 20' },
  food_at_least: { args: { count: 'number' }, says: 'its food is at least <count> of 20' },
  slept: { args: {}, says: 'it has slept in a bed since the project began' },
};

/** Tests that hold a design against the world: without one they say nothing. */
export const OF_A_DESIGN = ['built', 'materials_ready', 'site_ready', 'stands'];

/** Returns what is wrong with a finish test, or null if it is well formed. */
export function checkFinish(f) {
  if (!f || typeof f !== 'object') return 'the finish test is missing';
  const k = FINISH_KINDS[f.kind];
  if (!k) return `unknown finish kind "${f.kind}"; use one of ${Object.keys(FINISH_KINDS).join(', ')}`;
  for (const [name, type] of Object.entries(k.args)) {
    if (typeof f[name] !== type || (type === 'number' && !Number.isFinite(f[name]))) return `${f.kind} needs ${name} as a ${type}`;
  }
  if (f.count != null && f.count < 1) return 'count must be at least 1';
  if (f.radius != null && (f.radius < 0 || f.radius > 64)) return 'radius must be between 0 and 64';
  return null;
}

/** Only the fields that belong to the kind. */
export function cleanFinish(f) {
  const k = FINISH_KINDS[f.kind];
  return Object.fromEntries([['kind', f.kind], ...Object.keys(k.args).map((a) => [a, typeof f[a] === 'string' ? bareName(f[a]) : f[a]])]);
}

/** A word for every colour or wood of a thing: whoever says wool means any wool. None of these is the name of an item. */
export const ANY = /^(wool|bed|carpet|log|planks|door|slab|stairs|fence|fence_gate|boat|sapling|leaves|axe|shovel|sword|hoe)$/;
/** How many of an item, or of every kind of it, lie in a list of counts. */
export const tally = (counts, item) => (ANY.test(item) ? Object.entries(counts ?? {}).reduce((s, [k, n]) => s + (k.endsWith(`_${item}`) ? n : 0), 0) : counts?.[item] ?? 0);

/** Models often write "minecraft:oak_log"; the game's inventory says "oak_log". */
export const bareName = (n) => String(n).trim().replace(/^minecraft:/, '');

/**
 * Whether the game shows the project finished.
 * @param {object} f a finish test
 * @param {object} p the current Perception
 * @param {{sleptSinceStart?:boolean, owned?:(item:string)=>{carried:number, stored:number}, survey?:any, home?:any}} history
 *   owned: what it carries and has in chests as it last saw them; survey: its design held against the world
 * @returns {{done:boolean, evidence:string}}
 */
export function evaluateFinish(f0, p, { sleptSinceStart = false, owned = null, survey = null, home = null } = {}) {
  // Projects logged before names were cleaned may still say "minecraft:..."
  const f = { ...f0, item: f0.item && bareName(f0.item), block: f0.block && bareName(f0.block) };
  switch (f.kind) {
    case 'has_item': {
      const n = tally(p.inventory, f.item) + (p.armor ?? []).filter((a) => a === f.item).length; // what it wears it has with it
      return { done: n >= f.count, evidence: `carries ${n} of ${f.count} ${f.item}` };
    }
    case 'owns_item': {
      const o = owned?.(f.item) ?? { carried: tally(p.inventory, f.item), stored: 0 };
      return { done: o.carried + o.stored >= f.count, evidence: `has ${o.carried + o.stored} of ${f.count} ${f.item} (carries ${o.carried}, ${o.stored} in chests)` };
    }
    case 'stored': {
      const o = owned?.(f.item) ?? { carried: tally(p.inventory, f.item), stored: 0 };
      return { done: o.stored >= f.count, evidence: `${o.stored} of ${f.count} ${f.item} lie in its chests (it carries ${o.carried})` };
    }
    case 'materials_ready': {
      if (!survey?.loaded) return { done: false, evidence: 'the design has not been measured from here' };
      const lacks = Object.entries(survey.needs).map(([k, n]) => { const o = owned?.(k) ?? { carried: 0, stored: 0 }; return [k, n - o.carried - o.stored]; }).filter(([, n]) => n > 0);
      return { done: !lacks.length, evidence: lacks.length ? `still lacks ${lacks.map(([k, n]) => `${n} ${k}`).join(', ')}` : 'has everything the design still takes' };
    }
    case 'site_ready': {
      if (!survey?.loaded) return { done: false, evidence: 'the place has not been measured from here' };
      if (survey.right > survey.total / 20) return { done: true, evidence: `${survey.right} blocks of the design stand there already` };
      const theirs = survey.stands?.others?.in_way; if (theirs) return { done: false, evidence: `${theirs} blocks of somebody else's building stand where the design comes` };
      const y = survey.yard ?? { above: survey.clear ?? 0, holes: survey.fill ?? 0 };
      return { done: !y.above && !y.holes, evidence: y.above || y.holes ? `${y.above} blocks still stand on the plot and ${y.holes} blocks of hole are in it` : 'the plot is bare and level' };
    }
    case 'stands': {
      if (!survey?.loaded) return { done: false, evidence: 'the place has not been measured from here' };
      return { done: survey.right >= f.count, evidence: `${survey.right} blocks of the design stand, of the ${f.count} meant here and ${survey.total} in all` };
    }
    case 'built': {
      if (!survey?.loaded) return { done: false, evidence: 'the place has not been measured from here' };
      return { done: !!survey.built, evidence: survey.built ? `all ${survey.total} blocks of the design stand` : `${survey.right} of ${survey.total} blocks of the design stand` };
    }
    case 'at_place': {
      const d = distance(p.where, f);
      return { done: d != null && d <= f.radius, evidence: d == null ? 'position unknown' : `${d.toFixed(1)} blocks from the place` };
    }
    case 'block_near': {
      const b = ANY.test(f.block) ? Object.entries(p.blocks ?? {}).filter(([k]) => k.endsWith(`_${f.block}`)).map(([, v]) => v).filter((v) => v.nearest).sort((q, r) => distance(q.nearest, f) - distance(r.nearest, f))[0] : p.blocks?.[f.block];
      // The perception lists the nearest of each kind to the character. If the character stands near the place,
      // that nearest one is a good stand-in; otherwise the project is not judged finished from afar.
      if (!b?.nearest) return { done: false, evidence: `sees no ${f.block}` };
      const d = distance(b.nearest, f);
      return { done: d <= f.radius, evidence: `nearest ${f.block} it sees is ${d.toFixed(1)} blocks from the place` };
    }
    case 'closed_room': {
      if (!home) return { done: false, evidence: 'has not yet seen what stands round its bed; it sees that when it is there' };
      if (home.gone) return { done: false, evidence: 'its bed is gone' };
      const lacks = [!home.closed && !home.roof && 'a roof over the bed', !home.closed && home.open_sides?.length && `a wall to the ${home.open_sides.join(', ')}`,
        !home.closed && home.roof && !home.open_sides?.length && 'something in a gap: one can still get in from outside', !home.door && 'a door'].filter(Boolean);
      const out = home.outside?.length ? `; outside it stand ${home.outside.map((t) => `${t.block} at ${t.x} ${t.y} ${t.z}`).join(', ')}` : '';
      return { done: !lacks.length, evidence: `${lacks.length ? `the room round its bed lacks ${lacks.join(' and ')}` : 'its bed stands in a closed room with a door'}${out}` };
    }
    case 'health_at_least': return { done: (p.health ?? 0) >= f.count, evidence: `health ${p.health} of ${f.count}` };
    case 'food_at_least': return { done: (p.food ?? 0) >= f.count, evidence: `food ${p.food} of ${f.count}` };
    case 'slept':
      return { done: sleptSinceStart, evidence: sleptSinceStart ? 'slept since the project began' : 'has not slept since the project began' };
    default:
      return { done: false, evidence: `unknown finish kind ${f.kind}` };
  }
}

function distance(a, b) {
  if (a?.x == null || a?.y == null || a?.z == null) return null;
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}
