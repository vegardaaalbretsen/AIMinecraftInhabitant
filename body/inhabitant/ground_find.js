// Where is there flat ground? Whoever wants to sow or to build walks about and looks for it, and can tell a slope from a
// meadow at a glance. These saw lists of blocks, and began wherever they happened to stand. What the ground is for, and
// which of the places to take, is not said here.
import Vec3 from 'vec3';

const NOTHING = /^(cave_|void_)?air$|^short_|^tall_|_tulip$|dandelion|poppy|flower|fern$|daisy|allium|orchid|bluet|cornflower|lily_of|^leaf_litter$|^snow$|^bush$|_bush$|petals$/;
const EARTH = /^(grass_block|dirt|coarse_dirt|podzol|farmland|rooted_dirt|moss_block|mud)$/; const OPEN = /^(sand|red_sand|gravel|stone|andesite|diorite|granite|tuff|sandstone|red_sandstone|terracotta|clay|snow_block|calcite)$/; const TREE = /_log$|leaves$/;

/** The ground at a place: how high, and what it is: earth, ground, water, tree or made. @param {(x:number,y:number,z:number)=>string|undefined} name */
export function groundAt(name, x, z, from, deep = 40) {
  let tree = false;
  for (let y = from; y > from - deep; y--) { const n = name(x, y, z); if (n === undefined) return null; if (NOTHING.test(n)) continue; if (TREE.test(n)) { tree = true; continue; } return { y, is: /^(water|seagrass|tall_seagrass|kelp|kelp_plant)$/.test(n) ? 'water' : EARTH.test(n) ? 'earth' : OPEN.test(n) ? 'ground' : 'made', tree }; }
  return null;
}

/** The levellest places of a size, the best first. @param {(x:number,z:number)=>any} at @param {{x:number,z:number}} me */
export function places(at, me, { width, length, within = 32, water = false, most = 4 }) {
  const all = []; const wet = []; if (water) for (let x = me.x - within - 5; x <= me.x + within + 5; x++) for (let z = me.z - within - 5; z <= me.z + within + 5; z++) { const g = at(x, z); if (g?.is === 'water' && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([i, k]) => { const n = at(x + i, z + k); return n && n.is !== 'water'; })) wet.push({ x, z, y: g.y }); } // the shore is enough
  const step = Math.max(1, Math.floor(Math.min(width, length) / 5));
  for (let x = me.x - within; x + width - 1 <= me.x + within; x += step) for (let z = me.z - within; z + length - 1 <= me.z + within; z += step) {
    const high = {}; let trees = 0; let earth = 0; let bad = false;
    for (let i = 0; i < width && !bad; i++) for (let k = 0; k < length; k++) { const g = at(x + i, z + k); if (!g || g.is === 'made' || g.is === 'water') { bad = true; break; } high[g.y] = (high[g.y] ?? 0) + 1; if (g.tree) trees++; if (g.is === 'earth') earth++; }
    if (bad) continue; const y = +Object.entries(high).sort((a, b) => b[1] - a[1])[0][0]; const move = Object.entries(high).reduce((s, [h, n]) => s + Math.abs(h - y) * n, 0);
    let near = null; for (const w of wet) { if (Math.abs(w.y - y) > 1) continue; const d = Math.max(x - w.x, w.x - x - width + 1, z - w.z, w.z - z - length + 1, 0); if (near === null || d < near) near = d; }
    if (water && near === null) near = 99; const far = Math.hypot(x + width / 2 - me.x, z + length / 2 - me.z);
    all.push({ x, y, z, to_move: move, steps: Object.keys(high).length - 1, trees, earth, water: near, far: Math.round(far), cost: move + trees * 0.5 + far * 0.3 + (water ? Math.min(near, 40) * 2 : 0) });
  }
  const out = []; for (const p of all.sort((a, b) => a.cost - b.cost)) { if (out.some((o) => Math.abs(o.x - p.x) < width && Math.abs(o.z - p.z) < length)) continue; out.push(p); if (out.length >= most) break; } return out;
}

export const placeWords = (p, w, l) => `${p.x} ${p.y} ${p.z} (north-west corner, y is the ground itself), ${w} by ${l}: ${p.to_move ? `${p.to_move} blocks to dig off or fill in to make it level` : 'all level'}${p.trees ? `, trees over ${p.trees} of it` : ''}${p.earth < w * l ? `, ${w * l - p.earth} of it no earth that can be tilled` : ''}${p.water == null ? '' : p.water >= 99 ? ', no water seen at its level' : p.water <= 1 ? ', water right beside it' : `, water ${p.water} blocks from its edge`}, ${p.far} blocks from here`;

export const GROUND_SKILLS = {
  find_ground: {
    description: 'Look over the land it can see for the levellest open places of width (east) by length (south) blocks, for whatever is to stand or grow there: tells for each how much there is to dig off or fill in, the trees, the earth and how far it is. With water yes it looks for water at the same level too, and tells how near. within is how far round it looks (default 32, at most 48). It walks nowhere, and what has been built on is left out.',
    args: { width: 'number', length: 'number', water: 'string?', within: 'number?' }, timeout_s: 60, retry_when: ['place'],
    needs: (_bot, a) => (a.width >= 1 && a.length >= 1 && a.width <= 40 && a.length <= 40 ? [] : ['a width and a length from 1 to 40']),
    run: async (bot, a) => {
      const me = bot.entity.position.floored(); const w = Math.round(a.width); const l = Math.round(a.length); const within = Math.max(Math.ceil(Math.max(w, l) / 2), Math.min(48, a.within ?? 32)); const map = new Map(); const see = bot.inhabitant?.canSeeSpot; let n = 0;
      for (let x = me.x - within - 5; x <= me.x + within + 5; x++) { for (let z = me.z - within - 5; z <= me.z + within + 5; z++) { const g = groundAt((i, j, k) => bot.blockAt(new Vec3(i, j, k), false)?.name, x, z, me.y + 24, 60); if (g) map.set(`${x},${z}`, g); } if (++n % 4 === 0) await new Promise((r) => setTimeout(r, 0)); if (bot.interrupt_code) return undefined; }
      const found = places((x, z) => map.get(`${x},${z}`), me, { width: w, length: l, within, water: a.water === 'yes', most: 12 });
      const seen = (p) => !see || [[0, 0], [w - 1, 0], [0, l - 1], [w - 1, l - 1], [w >> 1, l >> 1]].filter(([i, k]) => { const g = map.get(`${p.x + i},${p.z + k}`); return g && see(new Vec3(p.x + i, g.y, p.z + k)); }).length >= 3; // only land it has really looked at
      const list = found.filter(seen).slice(0, 4); a._found = list.length; const told = list.length ? `The levellest places it can see: ${list.map((p) => placeWords(p, w, l)).join('; ')}.` : `It sees no open ground of ${w} by ${l} within ${within} blocks from here; from a higher or another spot it may.`; return { told };
    },
    done: (_bot, a) => a._found > 0,
  },
};
