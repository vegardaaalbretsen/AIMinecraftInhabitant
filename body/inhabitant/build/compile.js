// From design to blocks (prompt 02b, step 2). A pure function: the same design at the same place always gives the
// same blocks, each with its direction (stairs, slabs, doors, logs) and the part of the design it belongs to, so
// every placed block can say why it is there.
//
// compile(design, at, info) -> {blocks, air, foundation, columns, questions, size, materials}
//   at:   {x, y, z, facing}: the front-left corner (as seen from outside, in front), y = the ground level there (the
//         block one stands on), facing = the way the front looks (north, south, east, west)
//   info: (blockName) => {states: string[]} | null, from minecraft-data; tells which blocks exist and which have an
//         axis or a slab type. Without it every name is taken as a block
//   blocks:     [{x, y, z, block, props, part, phase, auto?}] in building order. auto: placed by the game with
//               another block (the top of a door), checked but never placed
//   air:        [{x, y, z, part}] spots that must be empty (rooms, doorways, the path round it)
//   foundation: [{x, z, top, block}] columns to fill downward from `top` while there is nothing solid below
//   columns:    [{x, z, near_y, mode, block, height?, props?, part}] work that follows the ground (paths, walls,
//               fences, garden soil): mode 'replace_top' or 'on_ground'
// questions is non-empty when the design does not fit (a door wider than its wall); then nothing else is set.
import { checkDesign, tidyDesign, drawnCells } from './design.js';

export const DIRS = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] };
const nameOf = (dx, dz) => Object.entries(DIRS).find(([, v]) => v[0] === dx && v[1] === dz)?.[0];
const HUNG = /ladder|torch|_door$|_sign$|lantern|button|carpet|pressure_plate|lever|banner|vine|flower|sapling/;
const PHASE = { foundation: 1, floor: 2, walls: 3, openings: 4, roof: 5, details: 5.5, decoration: 6, contents: 7 };
const LOCAL = { front: [0, -1], back: [0, 1], left: [-1, 0], right: [1, 0] };
const k2 = (x, z) => `${x},${z}`;
const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const N8 = [...N4, [1, 1], [1, -1], [-1, 1], [-1, -1]];

/** The frame of a building: local x runs left to right seen from the front, local z from front to back. */
export function frame(at) {
  const f = DIRS[at.facing];
  if (!f) throw new Error(`facing must be one of ${Object.keys(DIRS).join(', ')}`);
  const back = [-f[0], -f[1]];
  const right = [-back[1], back[0]];
  return {
    world: (lx, ly, lz) => ({ x: at.x + lx * right[0] + lz * back[0], y: at.y + ly, z: at.z + lx * right[1] + lz * back[1] }),
    dir: (dx, dz) => nameOf(dx * right[0] + dz * back[0], dx * right[1] + dz * back[1]),
  };
}

function footprintCells(f) {
  const cells = new Set();
  let W; let D;
  if (f.shape === 'drawn') { W = Math.max(...f.rows.map((r) => r.trimEnd().length)); D = f.rows.length; for (const k of drawnCells(f.rows)) cells.add(k); } else if (f.shape === 'circle') {
    W = D = f.diameter;
    const r = f.diameter / 2;
    for (let x = 0; x < W; x++) for (let z = 0; z < D; z++) if ((x + 0.5 - r) ** 2 + (z + 0.5 - r) ** 2 <= r * r + 0.25) cells.add(k2(x, z));
  } else {
    W = f.width; D = f.depth;
    for (let x = 0; x < W; x++) for (let z = 0; z < D; z++) cells.add(k2(x, z));
    if (f.shape === 'L') {
      const [fz, lx] = f.cut_corner.split('_');
      const xs = lx === 'left' ? [0, f.cut_width] : [W - f.cut_width, W];
      const zs = fz === 'front' ? [0, f.cut_depth] : [D - f.cut_depth, D];
      for (let x = xs[0]; x < xs[1]; x++) for (let z = zs[0]; z < zs[1]; z++) cells.delete(k2(x, z));
    }
  }
  return { cells, W, D };
}
const parse = (k) => k.split(',').map(Number);
const dilate = (cells, n) => {
  let out = new Set(cells);
  for (let i = 0; i < n; i++) { const next = new Set(out); for (const k of out) { const [x, z] = parse(k); for (const [dx, dz] of N8) next.add(k2(x + dx, z + dz)); } out = next; }
  return out;
};

/** @returns {{blocks:any[], air:any[], foundation:any[], columns:any[], questions:string[], size?:any, materials?:Record<string,number>}} */
export function compile(given, at, info = null) {
  const design = tidyDesign(given);
  const questions = checkDesign(design, info ? (n) => info(n) !== null : () => true);
  if (questions.length) return { blocks: [], air: [], foundation: [], columns: [], questions };
  const fr = frame(at);
  const out = { blocks: [], air: [], foundation: [], columns: [], questions: [] };
  const states = (name) => new Set(info?.(name)?.states ?? []);
  const taken = new Map(); // "x,y,z" (local) -> index in blocks
  const put = (lx, ly, lz, block, part, phase, props = {}, auto = false) => {
    const key = `${lx},${ly},${lz}`;
    const s = states(block);
    const p = { ...props };
    if (s.has('axis') && !p.axis) p.axis = 'y';
    if (s.has('type') && /_slab$/.test(block) && !p.type) p.type = 'bottom';
    const w = fr.world(lx, ly, lz);
    const entry = { ...w, block, props: p, part, phase: PHASE[phase], group: phase, ...(auto ? { auto: true } : {}) };
    { const w0 = taken.has(key) ? out.blocks[taken.get(key)] : null; if (w0 && !w0.cut && (w0.group === 'walls' || w0.cuts_wall) && phase === 'details' && /_slab$|_stairs$|_fence$|^air$/.test(block)) Object.assign(entry, { cuts_wall: true, up: ly, across: lx, back: lz }); }
    // a post drawn by hand into a wall goes up with the wall: put off to the end, the logs over it had nothing to stand on
    const was = taken.has(key) ? out.blocks[taken.get(key)] : null; if (was && !was.cut && phase === 'details' && ['floor', 'walls', 'roof'].includes(was.group) && !HUNG.test(block)) entry.phase = was.phase;
    if (taken.has(key)) out.blocks[taken.get(key)] = entry; else { taken.set(key, out.blocks.length); out.blocks.push(entry); }
  };
  const air = (lx, ly, lz, part) => out.air.push({ ...fr.world(lx, ly, lz), part, _l: `${lx},${ly},${lz}` });

  if (design.kind === 'building') building(design, fr, put, air, out, { states, cut: (lx, ly, lz) => { const k = `${lx},${ly},${lz}`; const i = taken.get(k); if (i !== undefined) { out.blocks[i] = { block: '', cut: true }; taken.delete(k); } }, held: (lx, ly, lz) => { const i = taken.get(`${lx},${ly},${lz}`); return i === undefined ? null : out.blocks[i].group === 'details' ? `${out.blocks[i].block} of "${out.blocks[i].part}"` : out.blocks[i].block; } });
  else if (design.kind === 'bridge') bridge(design, fr, put);
  else if (design.kind === 'room_underground') underground(design, fr, put, air, out);
  else lineOrGarden(design, fr, out);
  if (out.questions.length) return { blocks: [], air: [], foundation: [], columns: [], questions: out.questions };

  out.blocks = out.blocks.map((b, i) => (b.cut ? null : b)); // places in the list still count for `taken` below
  // the head end of a bed comes with the bed: its spot has to be empty before
  const comes = (l) => { const b = out.blocks[taken.get(l)]; return b?.auto && b.group === 'contents'; };
  out.air = out.air.filter((a) => !taken.has(a._l) || comes(a._l)).map(({ _l, ...a }) => a);
  out.blocks = out.blocks.filter(Boolean);
  out.blocks.sort((a, b) => a.phase - b.phase || a.y - b.y || a.z - b.z || a.x - b.x);
  const materials = {};
  const count = (b, n = 1) => { materials[b] = (materials[b] ?? 0) + n; };
  for (const b of out.blocks) if (!b.auto) count(b.block);
  for (const f of out.foundation) count(f.block, 2); // a guess at how deep the ground falls away; checked again on site
  for (const c of out.columns) count(c.block, c.height ?? 1);
  // a roof over a path is no ground: the path to a door was laid on top of the porch, and porch and path took turns in one spot for ever
  if (out.columns.length) { const over = new Map(); for (const b of out.blocks) { const k = k2(b.x, b.z); if (!over.has(k)) over.set(k, []); over.get(k).push(b.y); } for (const c of out.columns) { const l = (over.get(k2(c.x, c.z)) ?? []).filter((y) => y > c.near_y); if (l.length) c.own = l; } }
  out.materials = materials;
  const ys = out.blocks.map((b) => b.y);
  out.size = { blocks: out.blocks.length, top: ys.length ? Math.max(...ys) : at.y };
  return out;
}

function building(d, fr, put, air, out, hand) {
  const { cells, W, D } = footprintCells(d.footprint);
  const has = (x, z) => cells.has(k2(x, z));
  const m = d.materials;
  const round = d.footprint.shape === 'circle';
  const perimeter = new Set([...cells].filter((k) => { const [x, z] = parse(k); return N8.some(([dx, dz]) => !has(x + dx, z + dz)); }));
  const isCorner = (x, z) => {
    if (round) return false;
    const ox = !has(x + 1, z) || !has(x - 1, z);
    const oz = !has(x, z + 1) || !has(x, z - 1);
    if (ox && oz) return true;
    return !ox && !oz && N8.slice(4).some(([dx, dz]) => !has(x + dx, z + dz)); // the inside corner of an L
  };
  const wh = d.wall_height;
  const levels = Array.from({ length: d.floors }, (_, k) => k * (wh + 1));
  const wallTop = levels[levels.length - 1] + wh;

  // the foundation: the ground under the floor and round it is filled where it falls away
  for (const k of cells) { const [x, z] = parse(k); const w = fr.world(x, 0, z); out.foundation.push({ x: w.x, z: w.z, top: w.y - 1, block: m.foundation }); }
  const ring = [...dilate(cells, 1)].filter((k) => !cells.has(k));
  for (const k of ring) { const [x, z] = parse(k); const w = fr.world(x, 0, z); out.foundation.push({ x: w.x, z: w.z, top: w.y, block: m.foundation }); }

  // floors and walls
  for (const [fi, fy] of levels.entries()) {
    const floorName = d.floors > 1 ? `floor ${fi + 1}` : 'the floor';
    for (const k of cells) {
      const [x, z] = parse(k);
      if (perimeter.has(k)) put(x, fy, z, isCorner(x, z) && m.corners ? m.corners : m.walls, fi === 0 ? 'the base of the walls' : `the wall between floors ${fi} and ${fi + 1}`, fi === 0 ? 'floor' : 'walls');
      else put(x, fy, z, m.floor, floorName, 'floor');
    }
    for (let y = fy + 1; y <= fy + wh; y++) {
      for (const k of cells) {
        const [x, z] = parse(k);
        if (perimeter.has(k)) put(x, y, z, isCorner(x, z) && m.corners ? m.corners : m.walls, isCorner(x, z) ? 'a corner post' : `the ${sideName(x, z, has)} wall`, 'walls');
        else air(x, y, z, `inside, ${floorName}`);
      }
    }
  }

  // doors and windows
  // doors first: a window is held against them
  const openings = withSymmetry([...d.openings].sort((a, b) => (b.type === 'door') - (a.type === 'door')).map((o) => ({ ...o })), d.symmetry, (wall) => wallCells(wall, cells, perimeter, isCorner).length);
  const doors = []; const windows = [];
  for (const [i, o] of openings.entries()) {
    const cellsOn = wallCells(o.wall, cells, perimeter, isCorner);
    if (Array.isArray(o.at)) { // one block of the wall, named: what stands in a line with it on that side
      const line = cellsOn.filter(([x, z]) => (LOCAL[o.wall][0] ? x === o.at[0] : z === o.at[1])); const i = line.findIndex(([x, z]) => x === o.at[0] && z === o.at[1]); const w = o.type === 'door' ? (o.width ?? 1) : o.width;
      const run = line.slice(i, i + w); const whole = i >= 0 && run.length === w && run.every(([x, z], n) => !n || Math.abs(x - run[n - 1][0]) + Math.abs(z - run[n - 1][1]) === 1);
      if (!whole) { out.questions.push(`The ${o.type} at [${o.at}] does not fit in the ${o.wall} wall there. That wall has these blocks without its corners: ${cellsOn.map((c) => `[${c}]`).join(' ').slice(0, 400)}. Where should it go?`); continue; }
      cellsOn.splice(0, cellsOn.length, ...run); o.at = 0;
    }
    const width = o.type === 'door' ? (o.width ?? 1) : o.width;
    const start = o.at === 'center' ? Math.floor((cellsOn.length - width) / 2) : o.at;
    if (start < 0 || start + width > cellsOn.length) { out.questions.push(`The ${o.type} on the ${o.wall} wall does not fit: that wall has room for ${cellsOn.length} blocks without its corners. Where should it go?`); continue; }
    const fy = levels[o.floor ?? 0];
    if (fy == null) { out.questions.push(`Opening ${i + 1} is on floor ${o.floor + 1}, which the building does not have. Which floor?`); continue; }
    const [ox, oz] = LOCAL[o.wall];
    for (const [x, z] of cellsOn.slice(start, start + width)) {
      if (o.type === 'door') {
        const facing = fr.dir(-ox, -oz); // a door takes the way its placer looks: from outside, in
        put(x, fy + 1, z, m.door, `the door in the ${o.wall} wall`, 'openings', { facing, half: 'lower' });
        put(x, fy + 2, z, m.door, `the door in the ${o.wall} wall (its top)`, 'openings', { facing, half: 'upper' }, true);
        doors.push({ x, z, fy, wall: o.wall });
      } else {
        if (o.sill + o.height - 1 > wh) { out.questions.push(`The window on the ${o.wall} wall is taller than the wall (${wh}). How high should it be?`); break; }
        const over = doors.find((dr) => dr.x === x && dr.z === z && o.sill <= 2 && dr.fy === fy); if (over) { out.questions.push(`The window on the ${o.wall} wall is drawn over the door at [${x}, ${z}] and shuts it. Which of the two moves, or does the window begin above the door (sill 3 or more)?`); break; }
        for (let y = fy + o.sill; y < fy + o.sill + o.height; y++) put(x, y, z, m.window, `a window in the ${o.wall} wall`, 'openings');
        windows.push({ x, z, fy, wall: o.wall, sill: o.sill });
      }
    }
  }

  // the roof
  const r = d.roof; let roofAt = null;
  if (r.shape === 'flat') {
    for (const k of cells) { const [x, z] = parse(k); put(x, wallTop + 1, z, m.roof, 'the roof', 'roof'); }
    if (r.battlements) for (const k of perimeter) { const [x, z] = parse(k); if ((x + z) % 2 === 0) put(x, wallTop + 2, z, m.battlements, 'the battlements', 'roof'); }
  } else if (r.shape !== 'none') {
    const E = dilate(cells, r.overhang);
    const colZ = new Map(); const rowX = new Map();
    for (const k of E) {
      const [x, z] = parse(k);
      const c = colZ.get(x) ?? [Infinity, -Infinity]; colZ.set(x, [Math.min(c[0], z), Math.max(c[1], z)]);
      const rr = rowX.get(z) ?? [Infinity, -Infinity]; rowX.set(z, [Math.min(rr[0], x), Math.max(rr[1], x)]);
    }
    const along = r.shape === 'hip' ? 'both' : (r.ridge === 'side_to_side' ? 'z' : 'x');
    const height = (x, z) => {
      const [z0, z1] = colZ.get(x); const [x0, x1] = rowX.get(z);
      const hz = r.shape === 'shed' ? z - z0 : Math.min(z - z0, z1 - z);
      const hx = r.shape === 'shed' ? x - x0 : Math.min(x - x0, x1 - x);
      if (along === 'z') return { h: hz, axis: 'z' };
      if (along === 'x') return { h: hx, axis: 'x' };
      // a hip roof: also the diagonals, so the inside corner of an L gets a valley, not a tall column under the roof
      const ray = (dx, dz) => { let n = 0; while (E.has(k2(x + dx * (n + 1), z + dz * (n + 1)))) n++; return n; };
      const hd = Math.min(ray(1, 1), ray(1, -1), ray(-1, 1), ray(-1, -1));
      const hmin = Math.min(hz, hx, hd);
      return { h: hmin, axis: hz <= hx ? 'z' : 'x' };
    };
    const base = wallTop + 1 - r.overhang;
    const H = new Map([...E].map((k) => { const [x, z] = parse(k); return [k, height(x, z)]; }));
    roofAt = new Map([...H].map(([k, v]) => [k, base + v.h]));
    for (const k of E) {
      const [x, z] = parse(k);
      const { h, axis } = H.get(k);
      const up = N4.filter(([dx, dz]) => H.get(k2(x + dx, z + dz))?.h === h + 1);
      const y = base + h;
      if (!up.length) put(x, y, z, m.roof_ridge, 'the ridge of the roof', 'roof');
      else {
        const [dx, dz] = up.find(([dx2]) => (axis === 'x' ? dx2 !== 0 : dx2 === 0)) ?? up[0];
        put(x, y, z, m.roof, `the ${slopeName(dx, dz)} slope of the roof`, 'roof', { facing: fr.dir(dx, dz), half: 'bottom' });
      }
      // under the roof: the gable ends are wall, the rest is open loft
      if (cells.has(k)) for (let yy = wallTop + 1; yy < y; yy++) {
        if (perimeter.has(k)) put(x, yy, z, m.walls, 'the gable end under the roof', 'roof');
        else air(x, yy, z, 'the loft under the roof');
      }
    }
  }

  // where a high part of the roof meets a lower one, the step between them is wall, or it rains in there
  if (roofAt) for (const [k, y] of roofAt) {
    if (!cells.has(k) || perimeter.has(k)) continue; const [x, z] = parse(k);
    const low = Math.min(...N4.map(([dx, dz]) => roofAt.get(k2(x + dx, z + dz)) ?? Infinity));
    for (let yy = Math.max(low + 1, wallTop + 1); yy < y; yy++) put(x, yy, z, m.walls, 'the wall between two heights of the roof', 'roof');
  }

  // the way up: a ladder on the inside of the back wall, through each floor above, and onto a flat roof
  if (d.inner_access?.type === 'ladder') {
    const topY = r.shape === 'flat' && d.roof_access ? wallTop + 1 : levels[levels.length - 1];
    const windowCells = new Set(windows.map((w) => k2(w.x, w.z)));
    const cx = (W - 1) / 2;
    const spot = [...cells].map(parse)
      .filter(([x, z]) => !perimeter.has(k2(x, z)) && perimeter.has(k2(x, z + 1)) && !windowCells.has(k2(x, z + 1)) && !doors.some((dr) => Math.abs(dr.x - x) + Math.abs(dr.z - z) <= 1))
      .sort((a, b) => Math.abs(a[0] - cx) - Math.abs(b[0] - cx) || a[0] - b[0])[0];
    if (!spot) out.questions.push('There is no place for a ladder on the inside of the back wall (keep one wall cell there without a window). Where should the way up go?');
    else {
      for (let y = 1; y <= topY; y++) put(spot[0], y, spot[1], 'ladder', y >= wallTop + 1 ? 'the ladder up onto the roof' : 'the ladder between the floors', 'openings', { facing: fr.dir(0, -1) });
      // a ladder hangs on a full block: at roof height the block behind it is wall, not roof
      if (topY > wallTop) put(spot[0], topY, spot[1] + 1, m.walls, 'the wall the top of the ladder hangs on', 'walls');
    }
  }

  // decoration
  for (const x of d.decoration) {
    if (x.type === 'beside_door') for (const dr of doors) {
      const [ox, oz] = LOCAL[dr.wall];
      for (const s of [-1, 1]) {
        const ax = oz !== 0 ? dr.x + s : dr.x + ox; const az = oz !== 0 ? dr.z + oz : dr.z + s;
        if (!cells.has(k2(ax, az))) put(ax, dr.fy + 1, az, x.block, 'beside the door', 'decoration');
      }
    }
    if (x.type === 'under_windows') for (const w of windows) {
      const [ox, oz] = LOCAL[w.wall];
      put(w.x + ox, w.fy + w.sill - 1, w.z + oz, x.block, 'under a window', 'decoration');
    }
    if (x.type === 'path_to_door') for (const dr of doors) {
      const [ox, oz] = LOCAL[dr.wall];
      for (let i = 1; i <= x.length; i++) {
        const w = fr.world(dr.x + ox * i, 0, dr.z + oz * i);
        out.columns.push({ x: w.x, z: w.z, near_y: w.y, mode: 'replace_top', block: x.block, part: 'the path to the door' });
      }
    }
    if (x.type === 'inside_corners') for (const fy of levels) for (const k of cells) {
      const [cx, cz] = parse(k);
      if (perimeter.has(k)) continue;
      const nextToCorner = N8.slice(4).some(([dx, dz]) => perimeter.has(k2(cx + dx, cz + dz)) && isCorner(cx + dx, cz + dz))
        && N4.filter(([dx, dz]) => perimeter.has(k2(cx + dx, cz + dz))).length >= 2;
      if (nextToCorner && !doors.some((dr) => Math.abs(dr.x - cx) + Math.abs(dr.z - cz) <= 1 && dr.fy === fy)) put(cx, fy + 1, cz, x.block, 'in a corner inside', 'decoration');
    }
  }
  drawn(d, fr, put, air, out, { ...hand, doors }, cells);
  furnish(d, fr, put, out, { room: new Set([...cells].filter((k) => !perimeter.has(k))), levels, W, D, inner: 1, held: hand.held,
    keep: new Map(doors.map((dr) => { const [ox, oz] = LOCAL[dr.wall]; return [`${dr.x - ox},${dr.fy + 1},${dr.z - oz}`, 'the way in at the door']; })) });
  // the site is levelled: two blocks round it are cleared as high as the building, so a slope does not bury a wall,
  // and it can walk round it and in at the door
  const top = Math.max(wallTop + 2, ...[...cells].map(() => 0)) + (r.shape === 'flat' || r.shape === 'none' ? 0 : Math.ceil(Math.max(W, D) / 2) + 1);
  for (const k of dilate(cells, 2)) { if (cells.has(k)) continue; const [x, z] = parse(k); for (let y = 1; y <= top; y++) air(x, y, z, 'the cleared ground round the building'); }
  for (const dr of doors) { const [ox, oz] = LOCAL[dr.wall]; for (let y = 1; y <= 2; y++) air(dr.x + ox, dr.fy + y, dr.z + oz, 'in front of the door'); }
}

/** What is drawn by hand, in its order, over all that stands so far. */
function drawn(d, fr, put, air, out, { states, cut, doors }, cells) {
  const lowest = new Map(); const mine = new Set();
  for (const x of d.details ?? []) {
    const a = x.from; const b = x.to ?? x.from; const lo = [0, 1, 2].map((k) => Math.min(a[k], b[k])); const hi = [0, 1, 2].map((k) => Math.max(a[k], b[k])); const s = states(x.block); const can = (n) => !s.size || s.has(n);
    const props = {}; const what = x.what ?? 'a detail drawn by hand';
    const door = doors.find((dr) => dr.x >= lo[0] && dr.x <= hi[0] && dr.z >= lo[2] && dr.z <= hi[2] && dr.fy + 1 <= hi[1] && dr.fy + 2 >= lo[1] && !(x.hollow && dr.x > lo[0] && dr.x < hi[0] && dr.z > lo[2] && dr.z < hi[2]));
    if (door) { out.questions.push(`The detail "${what}" (${x.block}, from [${x.from}]) is drawn over the door at [${door.x}, ${door.fy + 1} to ${door.fy + 2}, ${door.z}], which would then not be there. Where does it begin and end instead?`); continue; }
    if (x.facing && can('facing')) { const [dx, dz] = LOCAL[x.facing]; props.facing = fr.dir(dx, dz); }
    if (x.half) { if (/_slab$/.test(x.block)) props.type = x.half; else if (can('half')) props.half = x.half; }
    if (x.axis && can('axis')) props.axis = x.axis === 'up' ? 'y' : ['east', 'west'].includes(x.axis === 'across' ? fr.dir(1, 0) : fr.dir(0, 1)) ? 'x' : 'z';
    for (let y = lo[1]; y <= hi[1]; y++) for (let i = lo[0]; i <= hi[0]; i++) for (let k = lo[2]; k <= hi[2]; k++) {
      const shell = [i, y, k].some((v, n) => v === lo[n] || v === hi[n]);
      if (x.block === 'air' || (x.hollow && !shell)) { cut(i, y, k); mine.delete(`${i},${y},${k}`); air(i, y, k, `inside, ${what}`); continue; }
      put(i, y, k, x.block, what, 'details', props); mine.add(`${i},${y},${k}`);
      if (!cells.has(k2(i, k)) && y <= 1) lowest.set(k2(i, k), Math.min(y, lowest.get(k2(i, k)) ?? 9));
    }
  }
  // what stands on the ground outside gets ground under it, as the walls do
  for (const [k, y] of lowest) { const [i, z] = parse(k); if (!mine.has(`${i},${y},${z}`)) continue; const w = fr.world(i, 0, z); out.foundation.push({ x: w.x, z: w.z, top: w.y + y - 1, block: d.materials.foundation }); }
  if (!mine.size) return;
  // a block with nothing beside it cannot be placed
  const all = new Set(out.blocks.filter((b) => !b.cut).map((b) => `${b.x},${b.y},${b.z}`)); const spots = [...mine].map((m) => { const [i, y, z] = parse(m); const w = fr.world(i, y, z); return { m, y, k: `${w.x},${w.y},${w.z}`, w }; });
  const held = new Set(out.blocks.filter((b) => !b.cut && b.group !== 'details').map((b) => `${b.x},${b.y},${b.z}`)); const todo = [...held]; for (const s of spots) if (s.y <= 1 && !held.has(s.k)) { held.add(s.k); todo.push(s.k); }
  while (todo.length) { const [x, y, z] = parse(todo.pop()); for (const [a, b, c] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) { const n = `${x + a},${y + b},${z + c}`; if (all.has(n) && !held.has(n)) { held.add(n); todo.push(n); } } }
  const loose = spots.filter((s) => all.has(s.k) && !held.has(s.k)); if (loose.length) out.questions.push(`${loose.length} blocks of the details touch nothing, neither the building nor the ground, such as the one at [${loose[0].m}]. What holds them?`);
}

const sideName = (x, z, has) => (!has(x, z - 1) ? 'front' : !has(x, z + 1) ? 'back' : !has(x - 1, z) ? 'left' : 'right');
const slopeName = (dx, dz) => (dz > 0 ? 'front' : dz < 0 ? 'back' : dx > 0 ? 'left' : 'right');

/** The wall cells on one side, without corners, in order from that side's left end as seen from outside. */
function wallCells(wall, cells, perimeter, isCorner) {
  const [ox, oz] = LOCAL[wall];
  const list = [...perimeter].map(parse).filter(([x, z]) => !cells.has(k2(x + ox, z + oz)) && !isCorner(x, z));
  const order = { front: ([x]) => x, back: ([x]) => -x, left: ([, z]) => z, right: ([, z]) => -z }[wall];
  return list.sort((a, b) => order(a) - order(b));
}

function withSymmetry(openings, symmetry, lengthOf) {
  if (symmetry !== 'left_right') return openings;
  const out = [...openings];
  const key = (o) => `${o.type}|${o.wall}|${o.at}|${o.floor ?? 0}`;
  const seen = new Set(out.map(key));
  for (const o of openings) {
    const w = o.type === 'door' ? (o.width ?? 1) : o.width;
    let m = null;
    if (Array.isArray(o.at)) continue; // a block named is that block
    if (o.wall === 'front' || o.wall === 'back') m = o.at === 'center' ? null : { ...o, at: lengthOf(o.wall) - o.at - w };
    else m = { ...o, wall: o.wall === 'left' ? 'right' : 'left', at: o.at === 'center' ? 'center' : lengthOf(o.wall === 'left' ? 'right' : 'left') - o.at - w };
    if (m && !seen.has(key(m))) { seen.add(key(m)); out.push(m); }
  }
  return out;
}

function bridge(d, fr, put) {
  // straight ahead from the start, in the facing direction: local -z is the front
  for (let i = 0; i < d.length; i++) for (let j = 0; j < d.width; j++) {
    put(j, 0, -i, d.deck, 'the deck of the bridge', 'floor');
    if (d.railing && (j === 0 || j === d.width - 1)) put(j, 1, -i, d.railing, 'the railing of the bridge', 'walls');
  }
}

/** What stands in the rooms. A spot that cannot be is asked about, with where it could be. `keep`: spots that stay free, and why. */
function furnish(d, fr, put, out, { room, levels, W, D, inner, keep, held = () => null }) {
  out.space = { floor: room.size * levels.length, taken: 0 }; out.unfurnished = d.contents == null;
  const used = new Map(); const spots = `${inner} to ${W - 1 - inner} across and ${inner} to ${D - 1 - inner} back`;
  const at = (x, fy, z) => `${x},${fy + 1},${z}`; const ladder = new Set(out.blocks.filter((b) => b.block === 'ladder').map((b) => `${b.x},${b.y},${b.z}`));
  const why = (x, fy, z) => { const w = fr.world(x, fy + 1, z); return !room.has(k2(x, z)) ? 'is not inside the room' : used.has(at(x, fy, z)) ? `is taken by the ${used.get(at(x, fy, z))}` : d.details?.length && held(x, fy + 1, z) && !ladder.has(`${w.x},${w.y},${w.z}`) ? `is where the ${held(x, fy + 1, z)} stands that is drawn there` : ladder.has(`${w.x},${w.y},${w.z}`) ? 'is where the ladder goes up' : keep.get(at(x, fy, z)) ? `is ${keep.get(at(x, fy, z))}` : null; };
  const over = (x, fy, z) => { if (!d.details?.length) return null; const w = fr.world(x, fy + 2, z); const h = ladder.has(`${w.x},${w.y},${w.z}`) ? null : held(x, fy + 2, z); return h && !/^\w*(torch|lantern|glass|glass_pane|slab|stairs|carpet|sign|banner|leaves|button|chain|fence|vine|trapdoor|bars) /.test(`${h} `) ? h : null; };
  // a room with corners cut off or parts standing out is not told as a full rectangle: that was answered with a plain one
  const plain = room.size === (W - 2 * inner) * (D - 2 * inner);
  const roomWords = (x, z, fy) => { const free = [...room].map(parse).filter((c) => !why(c[0], fy, c[1])); if (!free.length) return 'no spot on that floor is free: what is drawn there fills all of it (a box with hollow true, or without its middle, leaves the room open)';
    if (plain && free.length > room.size / 2) return `the room is ${spots}`; const near = free.sort((a, b) => Math.hypot(a[0] - x, a[1] - z) - Math.hypot(b[0] - x, b[1] - z)).slice(0, 4); return `the outline can stay as it is, only this has to move; the nearest free spots inside its walls are ${near.map((n) => `[${n[0]}, ${n[1]}]`).join(' ')}`; };
  for (const c of d.contents ?? []) {
    const [x, z] = c.at; const fy = levels[(c.floor ?? 1) - 1]; const bad = why(x, fy, z);
    if (bad) { out.questions.push(`The ${c.block} at [${x}, ${z}] ${bad}; ${roomWords(x, z, fy)}. Where should it stand?`); continue; }
    if (!/_bed$/.test(c.block)) { used.set(at(x, fy, z), c.block); put(x, fy + 1, z, c.block, `the ${c.block} in the room`, 'contents'); continue; }
    const lid = [[x, z], ...(c.head ? [[x + LOCAL[c.head][0], z + LOCAL[c.head][1]]] : [])].map(([i, j]) => over(i, fy, j)).find(Boolean); if (lid) { out.questions.push(`The ${c.block} at [${x}, ${z}] has the ${lid} right on top of it, and nobody can sleep under that: a bed needs the block above it free. Where should it stand?`); continue; }
    const head = (c.head ? [c.head] : ['back', 'left', 'right', 'front']).find((h) => !why(x + LOCAL[h][0], fy, z + LOCAL[h][1]) && !over(x + LOCAL[h][0], fy, z + LOCAL[h][1]));
    if (!head) { out.questions.push(`The ${c.block} at [${x}, ${z}] is two blocks long, and there is no room for its head${c.head ? ` towards the ${c.head}` : ''}. Where should it stand, and which way (head)?`); continue; }
    const [hx, hz] = LOCAL[head]; const facing = fr.dir(hx, hz); used.set(at(x, fy, z), c.block); used.set(at(x + hx, fy, z + hz), c.block);
    put(x, fy + 1, z, c.block, `the ${c.block} in the room`, 'contents', { facing, part: 'foot' }); put(x + hx, fy + 1, z + hz, c.block, `the head of the ${c.block}`, 'contents', { facing, part: 'head' }, true);
  }
  out.space.taken = used.size;
}

function underground(d, fr, put, air, out) {
  const W = d.footprint.width; const D = d.footprint.depth; const m = d.materials;
  const yf = -d.depth;
  for (let x = 0; x < W; x++) for (let z = 0; z < D; z++) {
    if (m.floor) put(x, yf, z, m.floor, 'the floor of the room underground', 'floor');
    for (let y = yf + 1; y <= yf + d.height; y++) air(x, y, z, 'the room underground');
  }
  if (m.walls) for (let x = -1; x <= W; x++) for (let z = -1; z <= D; z++) {
    if (x >= 0 && x < W && z >= 0 && z < D) continue;
    if (z === -1 && x === Math.floor(W / 2)) continue; // the way in
    for (let y = yf + 1; y <= yf + d.height; y++) put(x, y, z, m.walls, 'the wall of the room underground', 'walls');
  }
  const cx = Math.floor(W / 2);
  for (let i = 0; i < d.depth; i++) {
    const lz = -d.depth + i - 1; const y = -1 - i;
    put(cx, y, lz, m.stairs, 'the stairs down to the room', 'floor', { facing: fr.dir(0, -1), half: 'bottom' });
    for (let h = 1; h <= 3; h++) air(cx, y + h, lz, 'headroom over the stairs');
  }
  for (let h = 1; h <= 2; h++) air(cx, yf + h, -1, 'the doorway of the room underground');
  const room = new Set(); for (let x = 0; x < W; x++) for (let z = 0; z < D; z++) room.add(k2(x, z));
  furnish(d, fr, put, out, { room, levels: [yf], W, D, inner: 0, keep: new Map([[`${cx},${yf + 1},0`, 'the way in from the stairs']]) });
}

/** Cells on the line between two points, both included. */
function line([x0, z0], [x1, z1]) {
  const out = [];
  const dx = Math.abs(x1 - x0); const dz = Math.abs(z1 - z0); const sx = x0 < x1 ? 1 : -1; const sz = z0 < z1 ? 1 : -1;
  let err = dx - dz; let x = x0; let z = z0;
  for (;;) { out.push([x, z]); if (x === x1 && z === z1) break; const e2 = 2 * err; if (e2 > -dz) { err -= dz; x += sx; } if (e2 < dx) { err += dx; z += sz; } }
  return out;
}

function lineOrGarden(d, fr, out) {
  const col = (lx, lz, extra) => { const w = fr.world(lx, 0, lz); out.columns.push({ x: w.x, z: w.z, near_y: w.y, ...extra }); };
  if (d.kind === 'garden') {
    const W = d.footprint.width; const D = d.footprint.depth;
    const gate = [Math.floor(W / 2), 0];
    for (let x = 0; x < W; x++) for (let z = 0; z < D; z++) {
      const edge = x === 0 || z === 0 || x === W - 1 || z === D - 1;
      if (edge) {
        const isGate = x === gate[0] && z === gate[1];
        col(x, z, { mode: 'on_ground', block: isGate ? d.gate : d.border, height: 1, props: isGate ? { facing: fr.dir(0, 1) } : {}, part: isGate ? 'the garden gate' : 'the garden fence', line: 'border', gate: isGate, fill: d.border });
      } else {
        col(x, z, { mode: 'replace_top', block: d.soil, part: 'the garden soil', ...(z % 2 === 0 ? { bare: true } : {}) });
        if (z % 2 === 1) col(x, z, { mode: 'on_ground', block: d.plants[(x - 1) % d.plants.length], height: 1, part: 'a plant in the garden', after: 'soil' });
      }
    }
    return;
  }
  const cells = [];
  const seen = new Set();
  for (let i = 1; i < d.points.length; i++) for (const c of line(d.points[i - 1], d.points[i])) {
    const key = k2(...c); if (seen.has(key)) continue; seen.add(key); cells.push({ c, dir: [Math.sign(d.points[i][0] - d.points[i - 1][0]), Math.sign(d.points[i][1] - d.points[i - 1][1])] });
  }
  if (d.kind === 'path') {
    const wide = new Set();
    const r = Math.floor((d.width - 1) / 2);
    // widened across the line, never along it (a diagonal stretch is widened both ways)
    for (const { c: [x, z], dir: [sx, sz] } of cells) for (let j = -r; j <= d.width - 1 - r; j++) {
      const offs = sx && sz ? [[j, 0], [0, j]] : [[-sz * j, sx * j]];
      for (const [ox, oz] of offs) {
        const key = k2(x + ox, z + oz); if (wide.has(key)) continue; wide.add(key); col(x + ox, z + oz, { mode: 'replace_top', block: d.material, part: 'the path' });
      }
    }
  } else if (d.kind === 'wall') {
    for (const { c: [x, z] } of cells) col(x, z, { mode: 'on_ground', block: d.material, height: d.height, part: 'the wall', line: 'wall', fill: d.material });
  } else {
    const gates = new Set(d.gates);
    cells.forEach(({ c: [x, z], dir: [dx, dz] }, i) => {
      if (gates.has(i)) col(x, z, { mode: 'on_ground', block: d.gate, height: 1, props: { facing: fr.dir(-dz, dx) }, part: 'a gate in the fence', line: 'fence', gate: true, fill: d.material });
      else col(x, z, { mode: 'on_ground', block: d.material, height: 1, part: 'the fence', line: 'fence', fill: d.material });
    });
  }
}
