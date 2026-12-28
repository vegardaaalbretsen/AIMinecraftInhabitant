// Names of items and blocks the game does not have, each with the names that come close. A test for a name that does
// not exist could never be met. `wool` is no item, for every wool has a colour, but it is a good word for any of them:
// the mind counts these words over all kinds (ANY in mind/finish.js, the same list).
export const ANY = /^(wool|bed|carpet|log|planks|door|slab|stairs|fence|fence_gate|boat|sapling|leaves|axe|shovel|sword|hoe)$/;

/** @param {any} registry @param {{items?:string[], blocks?:string[]}} a @returns {{name:string, close:string[]}[]} */
export function unknownNames(registry, { items = [], blocks = [] }) {
  const out = [];
  for (const [names, all] of [[items, registry.itemsByName], [blocks, registry.blocksByName]]) {
    for (const name of new Set(names)) {
      if (all[name] || ANY.test(name)) continue;
      const words = String(name).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
      const score = (n) => { const w = n.split('_'); return words.filter((x) => w.includes(x) || w.includes(x.replace(/s$/, ''))).length / Math.max(words.length, 1) - w.length / 100; };
      const close = Object.keys(all).map((n) => [n, score(n)]).filter(([, s]) => s > 0).sort((p, q) => q[1] - p[1] || p[0].localeCompare(q[0])).slice(0, 20).map(([n]) => n);
      out.push({ name, close });
    }
  }
  return out;
}
