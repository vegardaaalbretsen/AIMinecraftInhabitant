// Finish tests: how the game shows that a project is done (rule 5: success comes from the game state).
// The Director writes one with each project. These kinds are a vocabulary of what can be checked,
// never a list of things to want: they name no item, block or place.

export const FINISH_KINDS = {
  has_item: { args: { item: 'string', count: 'number' }, says: 'it carries at least <count> of <item>' },
  at_place: { args: { x: 'number', y: 'number', z: 'number', radius: 'number' }, says: 'it stands within <radius> blocks of x y z' },
  block_near: { args: { block: 'string', x: 'number', y: 'number', z: 'number', radius: 'number' }, says: 'it can see a <block> within <radius> blocks of x y z' },
  slept: { args: {}, says: 'it has slept in a bed since the project began' },
};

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

/** Models often write "minecraft:oak_log"; the game's inventory says "oak_log". */
export const bareName = (n) => String(n).trim().replace(/^minecraft:/, '');

/**
 * Whether the game shows the project finished.
 * @param {object} f a finish test
 * @param {object} p the current Perception
 * @param {{sleptSinceStart?:boolean}} history
 * @returns {{done:boolean, evidence:string}}
 */
export function evaluateFinish(f0, p, { sleptSinceStart = false } = {}) {
  // Projects logged before names were cleaned may still say "minecraft:..."
  const f = { ...f0, item: f0.item && bareName(f0.item), block: f0.block && bareName(f0.block) };
  switch (f.kind) {
    case 'has_item': {
      const n = p.inventory?.[f.item] ?? 0;
      return { done: n >= f.count, evidence: `carries ${n} ${f.item}` };
    }
    case 'at_place': {
      const d = distance(p.where, f);
      return { done: d != null && d <= f.radius, evidence: d == null ? 'position unknown' : `${d.toFixed(1)} blocks from the place` };
    }
    case 'block_near': {
      const b = p.blocks?.[f.block];
      // The perception lists the nearest of each kind to the character. If the character stands near the place,
      // that nearest one is a good stand-in; otherwise the project is not judged finished from afar.
      if (!b?.nearest) return { done: false, evidence: `sees no ${f.block}` };
      const d = distance(b.nearest, f);
      return { done: d <= f.radius, evidence: `nearest ${f.block} it sees is ${d.toFixed(1)} blocks from the place` };
    }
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
