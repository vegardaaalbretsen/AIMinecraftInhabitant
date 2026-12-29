// Ways to walk on: a path over the ground, steps where it rises, a deck where there is water, or a bridge from one height
// to another. Everybody ran up and down the bare hillside, for there was nothing to make a way with. Where one goes,
// how wide and of what is for the mind to say.
import Vec3 from 'vec3';
import * as skills from '../src/agent/library/skills.js';
import { inv } from './helpers.js';
import { GROUND, clear } from './prospect.js';

const DECK = ['cobblestone', 'cobbled_deepslate', 'andesite', 'diorite', 'granite', 'stone', 'dirt']; const LONG = 120; const WIDE = 8;
const SOFT = /^(grass_block|dirt|coarse_dirt|rooted_dirt|podzol|mycelium)$/;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const k2 = (x, z) => `${x},${z}`;

/** The height of the ground in a column: {y, wet} of its top block, or null when something is built there or it is out of sight. */
export function topOf(at, x, z, y) {
  for (let h = y + 12; h > y - 24; h--) {
    const b = at(new Vec3(x, h, z)); if (!b) return null; if (b.name === 'water') return { y: h, wet: true }; if (b.name === 'lava') return null;
    if (b.boundingBox !== 'block' || /leaves|_log$|_wood$/.test(b.name)) { if (/_log$|_wood$/.test(b.name)) return null; continue; }
    return GROUND.test(b.name) || /^(dirt_path|cobblestone|\w*ice|snow_block)$/.test(b.name) ? { y: h, wet: false } : null;
  }
  return null;
}

/** The columns from one place to another by the easiest ground: rises, water and detours all cost. @returns {{x:number,z:number,y:number,wet:boolean}[]|null} */
export function route(top, a, b) {
  const x0 = Math.min(a.x, b.x) - WIDE; const x1 = Math.max(a.x, b.x) + WIDE; const z0 = Math.min(a.z, b.z) - WIDE; const z1 = Math.max(a.z, b.z) + WIDE;
  const tops = new Map(); const get = (x, z, y) => { const k = k2(x, z); if (!tops.has(k)) tops.set(k, top(x, z, y)); return tops.get(k); };
  const s = get(a.x, a.z, a.y); if (!s) return null; const best = new Map([[k2(a.x, a.z), 0]]); const from = new Map(); const todo = [{ x: a.x, z: a.z, ...s, c: 0, f: 0 }]; const done = new Set();
  while (todo.length) {
    let i = 0; for (let j = 1; j < todo.length; j++) if (todo[j].f < todo[i].f) i = j; const n = todo[i]; todo[i] = todo.at(-1); todo.pop(); const k = k2(n.x, n.z); if (done.has(k)) continue; done.add(k);
    if (n.x === b.x && n.z === b.z) { const out = [n]; for (let p = from.get(k); p; p = from.get(k2(p.x, p.z))) out.push(p); return out.reverse().map(({ x, z, y, wet }) => ({ x, z, y, wet })); }
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = n.x + dx; const z = n.z + dz; if (x < x0 || x > x1 || z < z0 || z > z1 || done.has(k2(x, z))) continue; const t = get(x, z, n.y); if (!t) continue;
      const rise = Math.abs(t.y - n.y); const last = from.get(k); const bend = last && (n.x - last.x !== dx || n.z - last.z !== dz) ? 0.3 : 0; const c = n.c + 1 + (rise > 1 ? rise * 4 : rise) + (t.wet ? 3 : 0) + bend;
      if (c < (best.get(k2(x, z)) ?? Infinity)) { best.set(k2(x, z), c); from.set(k2(x, z), n); todo.push({ x, z, ...t, c, f: c + Math.abs(x - b.x) + Math.abs(z - b.z) }); }
    }
  }
  return null;
}

/** Heights one can walk: no more than one up or down from column to column, half cut into the ground and half filled up. Over water it stays at the top. */
export function graded(cells) {
  const y = cells.map((c) => c.y); const low = [...y]; const high = [...y];
  for (let i = 1; i < y.length; i++) { low[i] = Math.min(low[i], low[i - 1] + 1); high[i] = Math.max(high[i], high[i - 1] - 1); }
  for (let i = y.length - 2; i >= 0; i--) { low[i] = Math.min(low[i], low[i + 1] + 1); high[i] = Math.max(high[i], high[i + 1] - 1); }
  return cells.map((c, i) => ({ ...c, h: Math.max(Math.floor((low[i] + high[i]) / 2), ...(c.wet ? [c.y] : [])) }));
}

/** A straight deck from one place to another, evenly up or down. */
export function deck(a, b) {
  const n = Math.max(Math.abs(b.x - a.x), Math.abs(b.z - a.z)) || 1; const out = [];
  for (let i = 0; i <= n; i++) { const x = Math.round(a.x + ((b.x - a.x) * i) / n); const z = Math.round(a.z + ((b.z - a.z) * i) / n); const h = Math.round(a.y + ((b.y - a.y) * i) / n); const l = out.at(-1); if (l && l.x !== x && l.z !== z) out.push({ x, z: l.z, h: l.h }); out.push({ x, z, h }); }
  return out;
}

/** The columns of every step, its width set across the way. */
export function widened(line, width) {
  return line.map((c, i) => { const n = line[i + 1] ?? c; const p = line[i - 1] ?? c; const alongX = Math.abs(n.x - p.x) >= Math.abs(n.z - p.z); const l = Math.floor((width - 1) / 2);
    return { ...c, cells: Array.from({ length: width }, (_, j) => j - l).sort((a, b) => Math.abs(a) - Math.abs(b)).map((o) => ({ x: c.x + (alongX ? 0 : o), z: c.z + (alongX ? o : 0) })) }; });
}

const plan = (bot, a) => {
  const from = { x: Math.floor(a.x), y: Math.floor(a.y), z: Math.floor(a.z) }; const to = { x: Math.floor(a.to_x), y: Math.floor(a.to_y), z: Math.floor(a.to_z) }; const at = (p) => bot.blockAt(p, false);
  if (a.bridge === 'yes') return deck(from, to); const r = route((x, z, y) => topOf(at, x, z, y), from, to); return r && graded(r);
};

export const PATHWAY = {
  make_way: {
    description: 'Make a way to walk on from x y z to to_x to_y to_z (y is the height of the ground itself), up to 120 blocks: by the easiest ground, round what is built, with a step of one block where the ground rises, plants and overhang cleared, and a deck where there is water. With bridge "yes" it is a straight deck through the air instead, over a valley, a ravine or a river. width 1 to 4 (default 2). block is what it is laid with, out of the pockets; without it, earth and grass are trodden to dirt_path with a shovel, which costs nothing, and only holes and water take a block. rail names a fence set along both sides of a bridge. With torches it lights the way every 8 blocks. It goes on where it broke off when it is given the same places again.',
    args: { x: 'number', y: 'number', z: 'number', to_x: 'number', to_y: 'number', to_z: 'number', width: 'number?', block: 'string?', bridge: 'string?', rail: 'string?' }, timeout_s: 600, retry_when: ['inventory', 'place'],
    needs: (bot, a) => {
      const long = Math.hypot(a.to_x - a.x, a.to_z - a.z); if (long > LONG) return [`a way of at most ${LONG} blocks at a time (this is ${Math.round(long)})`]; const miss = [];
      if (a.block && !inv(bot)[a.block]) miss.push(`${a.block} in its inventory`); if (a.rail && !inv(bot)[a.rail]) miss.push(`${a.rail} in its inventory`);
      const deckOf = a.block ?? DECK.find((n) => inv(bot)[n]); if (a.bridge === 'yes' && !deckOf) miss.push('blocks for the deck');
      if (!a.block && a.bridge !== 'yes' && !bot.inventory.items().some((i) => i.name.endsWith('_shovel'))) miss.push('a shovel, to tread a path with, or a block to lay it with');
      return miss;
    },
    run: async (bot, a) => {
      if (Math.hypot(bot.entity.position.x - a.x, bot.entity.position.z - a.z) > 24) await skills.goToPosition(bot, a.x, a.y + 1, a.z, 3); a._whole = false;
      const line = plan(bot, a); if (!line) { const told = 'No way between those two places over ground it can see: something built, trunks or lava stand in between, or a place is not on the ground'; skills.log(bot, told); return { told }; }
      bot.modes?.pause?.('unstuck'); // laying block after block from one spot is not being stuck
      const width = Math.min(4, Math.max(1, Math.round(a.width ?? 2))); const at = (p) => bot.blockAt(p, false); let laid = 0; let over = 0; let lights = 0; const left = []; const lack = new Set(); const until = Date.now() + 560_000;
      const kept = (p) => bot.inhabitant?.leftovers?.isBuilt?.(at(p)) && at(p)?.name !== a.block; const same = (b, name) => b?.name === name;
      const put = async (name, p) => { await skills.placeBlock(bot, name, p.x, p.y, p.z, 'bottom', true); const ok = same(at(p), name); if (ok) bot.inhabitant?.leftovers?.keep({ x: p.x, y: p.y, z: p.z, block: name }); return ok; };
      for (const [i, s] of widened(line, width).entries()) {
        if (bot.interrupt_code || Date.now() > until) break;
        for (const c of s.cells) {
          const p = new Vec3(c.x, s.h, c.z); if (bot.interrupt_code) break; if (kept(p) || kept(p.offset(0, 1, 0))) continue;
          const over3 = [3, 2, 1].map((dy) => p.offset(0, dy, 0)).filter((q) => { const b = at(q); return b && b.boundingBox === 'block' && !kept(q); });
          if (bot.entity.position.distanceTo(p.offset(0.5, 1, 0.5)) > 3.5) { const near = line[Math.max(0, i - 1)]; await skills.goToPosition(bot, near.x, near.h + 1, near.z, 1); }
          for (const q of over3) await clear(bot, q);
          const b = at(p); const hole = !b || b.boundingBox !== 'block'; const name = a.block ?? (hole ? DECK.find((n) => inv(bot)[n]) : null);
          if (a.block ? same(b, a.block) : same(b, 'dirt_path')) { laid++; continue; }
          if (hole || a.block) {
            if (!name || !inv(bot)[name]) { lack.add(name ?? 'a block for holes and water'); left.push(p); continue; }
            if (!hole && !(await clear(bot, p))) { left.push(p); continue; }
            // up or down a step in the air there is nothing beside it: one goes under first, to hold it
            const last = line[i - 1]; if (hole && last && last.h !== s.h && ![[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]].some((d) => at(p.offset(...d))?.boundingBox === 'block')) await put(name, last.h < s.h ? p.offset(0, -1, 0) : new Vec3(last.x, s.h, last.z));
            if (await put(name, p)) { laid++; if (hole) over++; } else left.push(p);
            if (hole && !a.block && SOFT.test(name)) { /* trodden below */ } else continue;
          }
          const soil = at(p); const shovel = bot.inventory.items().find((t) => t.name.endsWith('_shovel'));
          if (SOFT.test(soil?.name ?? '') && shovel) { // what grows on it first, or the shovel does nothing
            const on = at(p.offset(0, 1, 0)); if (on && !/^(cave_)?air$/.test(on.name)) { await skills.breakBlockAt(bot, p.x, p.y + 1, p.z); await wait(100); }
            await bot.equip(shovel, 'hand'); await bot.activateBlock(at(p), new Vec3(0, 1, 0)); await wait(120); if (same(at(p), 'dirt_path')) { if (!hole) laid++; } else if (!hole) left.push(p);
          } else if (!hole) laid++; // rock and sand are a way as they are
        }
        const side = s.cells.length > 1 ? s.cells.at(-1) : null; const outer = side && [side.x + Math.sign(side.x - s.x), side.z + Math.sign(side.z - s.z)];
        if (a.bridge === 'yes' && a.rail) for (const e of [s.cells.at(-1), s.cells.at(-2)].filter(Boolean)) { if (width < 3) break; const q = new Vec3(e.x, s.h + 1, e.z); if (inv(bot)[a.rail] && at(q)?.boundingBox !== 'block') await put(a.rail, q); }
        if (i % 8 === 4 && inv(bot).torch) { const q = a.bridge === 'yes' || !outer ? null : new Vec3(outer[0], s.h, outer[1]); const g = q && topOf(at, q.x, q.z, s.h); if (g && !g.wet && Math.abs(g.y - s.h) <= 2 && /^(cave_)?air$|short_grass/.test(at(new Vec3(q.x, g.y + 1, q.z))?.name ?? '')) { await skills.placeBlock(bot, 'torch', q.x, g.y + 1, q.z, 'bottom', true); lights++; } }
      }
      const total = line.length * width; a._whole = !bot.interrupt_code && laid >= total * 0.9 && !lack.size;
      const told = `${laid} of ${total} blocks of the way are there, ${line.length} long and ${width} wide, from ${line[0].x} ${line[0].h} ${line[0].z} to ${line.at(-1).x} ${line.at(-1).h} ${line.at(-1).z}${over ? `; ${over} of them laid over water or a hole` : ''}${lights ? `; ${lights} torches beside it` : ''}${lack.size ? `; it ran out of: ${[...lack].join(', ')}` : ''}${left.length ? `; not done: ${left.slice(0, 4).map((p) => `${p.x} ${p.y} ${p.z}`).join(', ')}${left.length > 4 ? ' and more' : ''}` : ''}`;
      skills.log(bot, told); return { told, laid, of: total, over_water_or_hole: over, torches: lights };
    },
    done: (_bot, a) => a._whole === true,
  },
};
