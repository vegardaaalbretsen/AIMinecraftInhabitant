// The Planner builds from the drawing of the plan and does not change it: that is the Strategist's. But whoever stands there
// with 128 stairs of oak, and a drawing that says dark oak, sees that the word is wrong. One said so in twenty-four answers, and
// each time the old word was put back unheard. So it is heard: the Strategist is told, and can change the word without drawing
// everything anew (drawing the whole thing again gave other walls, and the old ones were broken down for them).
const KINDS = /_(planks|stairs|slab|log|wood|fence|fence_gate|door|trapdoor|bed|wool|carpet|glass|glass_pane|wall|bricks|sign|button|pressure_plate|leaves|terracotta|concrete)$/;
const kindOf = (n) => (typeof n === 'string' ? KINDS.exec(n)?.[1] ?? null : null);

/**
 * Where the design given names another kind of the same thing than the one drawn, and only that one is owned: {dark_oak_stairs: 'oak_stairs'}.
 * @param {any} drawn @param {any} given @param {(item:string)=>{carried:number, stored:number}} owned
 */
export function otherKinds(drawn, given, owned) {
  const found = {}; const has = (n) => { const o = owned(n); return o.carried + o.stored > 0; };
  const walk = (a, b) => {
    if (typeof a === 'string') { if (typeof b === 'string' && a !== b && kindOf(a) && kindOf(a) === kindOf(b)) (found[a] ??= new Set()).add(b); return; }
    if (a && b && typeof a === 'object' && typeof b === 'object') for (const k of Object.keys(a)) if (k in b) walk(a[k], b[k]);
  };
  walk(drawn, given);
  const out = Object.entries(found).filter(([a, b]) => b.size === 1 && !has(a) && has([...b][0])).map(([a, b]) => [a, [...b][0]]);
  return out.length ? Object.fromEntries(out) : null;
}

/** Every block name in it. */
export const namesIn = (design) => new Set(JSON.stringify(design ?? null).match(/(?<=")[a-z0-9_]+(?=")/g) ?? []);

/** The design with other kinds in the place of those named, wherever they stand in it. */
export function withKinds(design, kinds) {
  if (typeof design === 'string') return Object.hasOwn(kinds, design) ? kinds[design] : design;
  if (Array.isArray(design)) return design.map((d) => withKinds(d, kinds));
  return design && typeof design === 'object' ? Object.fromEntries(Object.entries(design).map(([k, v]) => [k, withKinds(v, kinds)])) : design;
}
