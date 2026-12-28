// A design is a description of a thing to build, not a list of blocks (prompt 02b). The mind fills it in; the
// builder only carries it out. There are no defaults for taste: when a description leaves a choice open, the
// builder does not guess. checkDesign returns the questions to ask the caller instead.
//
// Kinds and what they take (lengths in blocks):
//   building: purpose, footprint, floors, wall_height, roof, materials, symmetry, openings, decoration
//     footprint: {shape:'rect', width, depth} | {shape:'L', width, depth, cut_width, cut_depth,
//                cut_corner:'front_left'|'front_right'|'back_left'|'back_right'} | {shape:'circle', diameter}
//     roof: {shape:'flat'|'gable'|'hip'|'shed'|'none', overhang?, ridge?:'side_to_side'|'front_to_back', battlements?}
//     materials: walls, floor, foundation, corners?, roof?, roof_ridge?, window?, door?, battlements?
//     symmetry: 'none' | 'left_right' (openings on the front and back are mirrored, left-wall openings are copied
//               to the right wall)
//     openings: [{type:'door'|'window', wall:'front'|'back'|'left'|'right', at:number|'center', width?, height?, sill?, floor?}]
//     decoration: [{type:'beside_door'|'under_windows'|'path_to_door'|'inside_corners', block, length?}]
//     inner_access: {type:'ladder'} when it has more floors, or roof_access on a flat roof: a ladder on the inside
//                   of the back wall, through a hole in each floor
//     roof_access: true|false, for a flat roof
//     contents: [{block, at:[across, back], floor?, head?}] what stands in its rooms; the builder places it last. Left
//               out (a design from before there were contents) it is empty, and the survey says that nobody has decided
//   path:   points [[x,z]...] (from the start corner), width, material. It follows the ground.
//   wall:   points, height, material. It stands on the ground.
//   fence:  points, material (a fence), gate? (a fence gate), gates: [index along the line]
//   bridge: length, width, deck, railing? (a fence or wall), straight ahead from the start at its height
//   garden: footprint (rect), border (fence), gate (fence gate), soil, plants: [block] (planted in rows)
//   room_underground: footprint (rect), height, depth (below the start), materials {floor?, walls?, stairs}
//
// Directions are the building's own: the front faces the way given when it is built (args.facing), left and
// right as seen by someone standing outside looking at that side.

/** The same in words for whoever fills one in. It names what can be described, and no material, size or purpose. */
export const DESIGN_FORMAT = `building: {kind, purpose, footprint, floors, wall_height, roof, roof_access, materials, symmetry, openings, inner_access, decoration}
  footprint: {shape: "rect", width, depth} | {shape: "L", width, depth, cut_width, cut_depth, cut_corner: front_left|front_right|back_left|back_right} | {shape: "circle", diameter} | {shape: "drawn", rows: ["  ####  ", "########", ...]}: any outline at all, seen from above, one text for each row from the front to the back, # where the building is and a space where it is not; 3 to 31 each way, in one piece
  roof: {shape: flat|gable|hip|shed, overhang: 0-2 and ridge: side_to_side|front_to_back (for a slope), battlements: true|false (for flat)}
  materials: {walls, floor, foundation, corners?, roof, roof_ridge?, window?, door?, battlements?}, each an exact block name; a sloped roof is made of stairs with a ridge of slabs or full blocks, a flat one of full blocks or slabs
  symmetry: none|left_right. floors: 1-4. wall_height: 2-6. roof_access: true|false (flat roof only)
  openings: [{type: door|window, wall: front|back|left|right, at: number|"center", width, height, sill (window: blocks above the floor it is on, 1 to 4), floor? (0 is the lowest, also when it is left out; 1 the one above it)}]
  openings can also have at: [across, back], the very block of the wall where it begins; the way to do it where a wall has corners in it
  inner_access: {type: "ladder"} or {type: "own"} (its own stairs, drawn in details), needed with more than one floor or with roof_access
  decoration: [{type: beside_door|under_windows|path_to_door|inside_corners, block, length?}] or []
  contents: [{block, at: [across, back], floor?: 1-4, head?: front|back|left|right}] or [], also for room_underground: what stands in its rooms, each on the floor. across and back count blocks from its front-left corner, which is [0, 0], seen from the front; the walls of a building stand on the outermost blocks, so in one of width w and depth d the room is 1 to w-2 across and 1 to d-2 back, and an underground room is 0 to w-1 and 0 to d-1. A bed takes the block at "at" and the next one towards head
  details: [{block, from: [across, up, back], to?: [across, up, back], hollow?: true, facing?: front|back|left|right, half?: top|bottom, axis?: up|across|back, what?: "its name"}] or []: whatever the rest cannot say, drawn freely by hand, each a block, a line, a wall or a box from one corner to the other. up 0 is the blocks of the floor itself, so what stands on the floor begins at up 1 and a door is at up 1 and 2; across and back count as for contents and may be negative or go past the walls, up to 12 blocks outside and 40 up. They come after the rest, in order, and take the place of what was there; block "air" takes away, and makes openings, holes in a floor and rooms open to each other. hollow leaves the inside of a box empty. So anything can be added: rooms divided by walls, parts that rise higher or stand out, something to sit under by the door, stairs, beams, patterns in a wall
path: {kind, points: [[x, z], ...], width, material}; wall: {kind, points, height, material}; points count from the start corner
fence: {kind, points, material, gate, gates: [index along the line]}
bridge: {kind, length, width, deck, railing?}
garden: {kind, footprint (rect), border, gate, soil, plants: [block, ...]}
room_underground: {kind, footprint (rect), height: 2-5, depth: 2-30 (how far its floor lies below the start; the footprint has a depth of its own), materials: {stairs, floor?, walls?}}`;

export const KINDS = ['building', 'path', 'wall', 'fence', 'bridge', 'garden', 'room_underground'];
const ROOFS = ['flat', 'gable', 'hip', 'shed', 'none'];
const SHAPES = ['rect', 'L', 'circle', 'drawn'];
const SIDES = ['front', 'back', 'left', 'right']; const MOST = 4000; // blocks in all its details
const WALLS = ['front', 'back', 'left', 'right'];
const DECORATIONS = ['beside_door', 'under_windows', 'path_to_door', 'inside_corners'];

const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;

/**
 * The same description with its words where the builder looks for them: `roof: "flat"` is `roof: {shape: "flat"}`.
 * Only what can mean one thing. What was left open stays open, and is asked.
 * @param {any} d @returns {any}
 */
export function tidyDesign(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return d;
  const t = { ...d };
  const shaped = (v, known) => {
    if (typeof v === 'string') return known.includes(v) ? { shape: v } : v;
    if (!v || typeof v !== 'object' || v.shape != null) return v;
    const said = [v.type, v.kind].find((x) => known.includes(x));
    return said ? { ...v, shape: said } : v;
  };
  if (d.roof != null) t.roof = shaped(d.roof, ROOFS);
  if (d.footprint != null) {
    t.footprint = shaped(d.footprint, SHAPES);
    if (SHAPES.includes(t.footprint?.shape)) {
      t.footprint = { ...t.footprint };
      for (const k of ['width', 'depth', 'diameter']) if (t.footprint[k] == null && d[k] != null) t.footprint[k] = d[k];
    }
  }
  if (t.roof?.shape) for (const k of ['battlements', 'overhang', 'ridge']) if (t.roof[k] == null && d[k] != null) t.roof = { ...t.roof, [k]: d[k] };
  if (t.roof_access == null && typeof t.roof?.roof_access === 'boolean') t.roof_access = t.roof.roof_access;
  if (Array.isArray(d.openings)) {
    t.openings = d.openings.map((o) => {
      if (!o || typeof o !== 'object') return o;
      const n = { ...o };
      if (n.type == null && ['door', 'window'].includes(o.kind)) n.type = o.kind;
      if (n.at == null && (o.position === 'center' || Number.isInteger(o.position))) n.at = o.position;
      // counted from the ground: a window that begins above the lowest storey is on a higher one
      const storey = (d.wall_height ?? 0) + 1; if (n.type === 'window' && n.floor == null && d.floors > 1 && Number.isInteger(n.sill) && n.sill > Math.max(4, d.wall_height ?? 4)) { n.floor = Math.min(d.floors - 1, Math.floor(n.sill / storey)); n.sill = Math.max(1, n.sill - n.floor * storey); }
      return n;
    });
  }
  return t;
}

/**
 * What the builder would have to guess. An empty list means the design can be built.
 * @param {any} d @param {(name:string)=>boolean} [known] whether a block name exists
 * @returns {string[]}
 */
export function checkDesign(d, known = () => true) {
  const q = [];
  const need = (cond, question) => { if (!cond) q.push(question); };
  const block = (name, what) => {
    if (name == null || name === '') { q.push(`Which block for ${what}?`); return false; }
    if (!known(name)) { q.push(`"${name}" is not a block; which block for ${what}?`); return false; }
    return true;
  };
  if (!d || typeof d !== 'object') return ['What should be built? The design is empty.'];
  if (!KINDS.includes(d.kind)) return [`What kind of thing is it (kind: ${KINDS.join(', ')})?`];

  if (d.kind === 'building') {
    need(typeof d.purpose === 'string' && d.purpose.trim(), 'What is the building for (purpose)?');
    footprint(d.footprint, q);
    need(isInt(d.floors, 1, 4), 'How many floors (floors: 1 to 4)?');
    need(isInt(d.wall_height, 2, 6), 'How high are the walls of each floor, in blocks (wall_height: 2 to 6)?');
    const r = d.roof;
    if (!r || !ROOFS.includes(r.shape)) q.push(`Which roof (roof: {shape: ${ROOFS.join(' | ')}})?`);
    else {
      if (['gable', 'hip', 'shed'].includes(r.shape)) {
        need(isInt(r.overhang, 0, 2), 'How far does the roof reach past the walls (roof.overhang: 0 to 2)?');
        if (r.shape !== 'hip') need(['side_to_side', 'front_to_back'].includes(r.ridge), 'Does the ridge run side_to_side or front_to_back (roof.ridge)?');
        if (d.footprint?.shape === 'circle') q.push('A round building can have a flat roof or none; which?');
      }
      if (r.shape === 'flat') need(typeof r.battlements === 'boolean', 'Does the flat roof have battlements (roof.battlements: true or false)?');
    }
    const m = d.materials ?? {};
    block(m.walls, 'the walls (materials.walls)');
    block(m.floor, 'the floor (materials.floor)');
    block(m.foundation, 'the foundation under the floor (materials.foundation)');
    if (m.corners != null) block(m.corners, 'the corners (materials.corners)');
    if (r && ['gable', 'hip', 'shed'].includes(r.shape)) {
      if (block(m.roof, 'the roof slopes (materials.roof, a stairs block)') && !/_stairs$/.test(m.roof)) q.push(`The roof slopes need a stairs block; "${m.roof}" is not one. Which?`);
      block(m.roof_ridge, 'the top of the roof (materials.roof_ridge, a full block or a slab)');
    }
    if (r?.shape === 'flat') { block(m.roof, 'the flat roof (materials.roof)'); if (r.battlements) block(m.battlements, 'the battlements (materials.battlements)'); }
    need(['none', 'left_right'].includes(d.symmetry), 'Is it symmetric (symmetry: none or left_right)?');
    // a building is whole, or it is a wall
    if (r?.shape === 'none') q.push('A building without a roof is not finished: rain, light and creatures come in from above. Which roof (roof: {shape: flat | gable | hip | shed})? Walls alone are kind wall.');
    if (Array.isArray(d.openings) && !d.openings.some((o) => o?.type === 'door')) q.push('A building without a door cannot be gone into without breaking it. Where is the door (openings: {type: "door", wall, at})?');
    if (!Array.isArray(d.openings)) q.push('Which doors and windows (openings: a list of {type, wall, at}; at least a door)?');
    else for (const [i, o] of d.openings.entries()) {
      need(['door', 'window'].includes(o?.type), `Opening ${i + 1}: a door or a window (type: door | window)?`);
      need(WALLS.includes(o?.wall), `Opening ${i + 1}: on which wall (wall: ${WALLS.join(' | ')})?`);
      need(o?.at === 'center' || isInt(o?.at, 0, 64) || (Array.isArray(o?.at) && o.at.length === 2 && o.at.every(Number.isInteger)), `Opening ${i + 1}: where along the wall (at: a number of blocks from its left end, or "center")?`);
      if (o?.type === 'window') {
        need(isInt(o.width, 1, 9), `Window ${i + 1}: how wide (width)?`);
        need(isInt(o.height, 1, 5), `Window ${i + 1}: how high (height)?`);
        need(isInt(o.sill, 1, 4), `Window ${i + 1}: how high above the floor does it start (sill)?`);
      }
      if (o?.type === 'door') need(o.width == null || isInt(o.width, 1, 2), `Door ${i + 1}: one or two wide?`);
    }
    if (d.floors > 1 || (r?.shape === 'flat' && d.roof_access === true)) {
      need(['ladder', 'own'].includes(d.inner_access?.type), 'How does one get from floor to floor inside? (inner_access: {type: "ladder"}, or {type: "own"} with stairs drawn in details)');
      if (d.inner_access?.type === 'own') need(Array.isArray(d.details) && d.details.some((x) => /_stairs$|^ladder$/.test(x?.block ?? '')), 'Its own way up is not drawn yet: which stairs or ladder, from where to where (details)?');
    }
    if (r?.shape === 'flat') need(typeof d.roof_access === 'boolean', 'Can one climb up onto the flat roof (roof_access: true or false)?');
    const has = (type) => Array.isArray(d.openings) && d.openings.some((o) => o?.type === type);
    // a door is two blocks that belong together: any other block would leave its top half missing for ever
    if (has('door') && block(m.door, 'the door (materials.door, a door block)') && !/_door$/.test(m.door)) q.push(`"${m.door}" is not a door. Which door block (materials.door)?`);
    if (has('window')) block(m.window, 'the windows (materials.window)');
    if (!Array.isArray(d.decoration)) q.push('Which decoration (decoration: a list of {type, block}), or none ([])?');
    else for (const [i, x] of d.decoration.entries()) {
      need(DECORATIONS.includes(x?.type), `Decoration ${i + 1}: which kind (${DECORATIONS.join(', ')})?`);
      block(x?.block, `decoration ${i + 1}`);
      if (x?.type === 'path_to_door') need(isInt(x.length, 1, 16), `Decoration ${i + 1}: how long is the path?`);
    }
    contents(d, q, block); details(d, q, block);
  } else if (['path', 'wall', 'fence'].includes(d.kind)) {
    need(Array.isArray(d.points) && d.points.length >= 2 && d.points.every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isInteger)), 'Which points does it run through ([[x, z], ...], at least two)?');
    block(d.material, `the ${d.kind} (material)`);
    if (d.kind === 'path') need(isInt(d.width, 1, 5), 'How wide is the path (width: 1 to 5)?');
    if (d.kind === 'wall') need(isInt(d.height, 1, 6), 'How high is the wall (height: 1 to 6)?');
    if (d.kind === 'fence') {
      if (!/_fence$|_wall$/.test(d.material ?? '')) q.push('The fence needs a fence or wall block. Which?');
      if (!Array.isArray(d.gates)) q.push('Where are the gates (indexes along the line), or none ([])?');
      else if (d.gates.length) block(d.gate, 'the gates (a fence gate)');
    }
  } else if (d.kind === 'bridge') {
    need(isInt(d.length, 2, 64), 'How long is the bridge (length: 2 to 64)?');
    need(isInt(d.width, 1, 5), 'How wide is the bridge (width: 1 to 5)?');
    block(d.deck, 'the deck (deck)');
    if (d.railing != null) block(d.railing, 'the railing');
  } else if (d.kind === 'garden') {
    footprint(d.footprint, q, ['rect']);
    block(d.border, 'the border (border, a fence)');
    block(d.gate, 'the gate (gate, a fence gate)');
    block(d.soil, 'the soil (soil)');
    if (!Array.isArray(d.plants) || !d.plants.length) q.push('What grows in it (plants: [block, ...])?');
    else d.plants.forEach((p, i) => block(p, `plant ${i + 1}`));
  } else if (d.kind === 'room_underground') {
    footprint(d.footprint, q, ['rect']);
    need(isInt(d.height, 2, 5), 'How high is the room (height: 2 to 5)?');
    need(isInt(d.depth, 2, 30), 'How deep below the start is its floor (depth: 2 to 30)?');
    // two deep and three high once stood out of the snow, with the sky for a roof
    if (isInt(d.depth, 2, 30) && isInt(d.height, 2, 5)) need(d.depth > d.height, `With its floor ${d.depth} below the start and ${d.height} high, the room comes out of the ground and has no roof. Deeper (depth: more than ${d.height}) or lower?`);
    const m = d.materials ?? {};
    if (block(m.stairs, 'the stairs down (materials.stairs)') && !/_stairs$/.test(m.stairs)) q.push(`"${m.stairs}" is not a stairs block. Which?`);
    if (m.floor != null) block(m.floor, 'the floor (materials.floor)');
    if (m.walls != null) block(m.walls, 'the walls (materials.walls)');
    contents(d, q, block);
  }
  return q;
}

function contents(d, q, block) {
  if (d.contents == null) return;
  if (!Array.isArray(d.contents)) { q.push('What stands in it (contents: a list of {block, at: [across, back]}), or nothing ([])?'); return; }
  for (const [i, c] of d.contents.entries()) {
    block(c?.block, `contents ${i + 1}`);
    if (!Array.isArray(c?.at) || c.at.length !== 2 || !c.at.every(Number.isInteger)) q.push(`Contents ${i + 1} (${c?.block}): where does it stand (at: [across, back], counted from the front-left corner)?`);
    if (c?.floor != null && !isInt(c.floor, 1, d.kind === 'building' ? d.floors : 1)) q.push(`Contents ${i + 1} (${c.block}): on which floor (floor: 1 to ${d.kind === 'building' ? d.floors : 1})?`);
    if (c?.head != null && !WALLS.includes(c.head)) q.push(`Contents ${i + 1} (${c.block}): which way does its head lie (head: ${WALLS.join(' | ')})?`);
  }
}

/** What is drawn by hand: any block anywhere on it and round it. Only what cannot be placed is asked about. */
function details(d, q, block) {
  if (d.details == null) return;
  if (!Array.isArray(d.details)) { q.push('What is drawn by hand (details: a list of {block, from, to}), or nothing ([])?'); return; }
  let all = 0; const spot = (p) => Array.isArray(p) && p.length === 3 && isInt(p[0], -12, 43) && isInt(p[1], 0, 40) && isInt(p[2], -12, 43);
  for (const [i, x] of d.details.entries()) {
    const n = `Detail ${i + 1} (${x?.what ?? x?.block})`;
    if (x?.block !== 'air') block(x?.block, `detail ${i + 1}`);
    if (/_door$|_bed$/.test(x?.block ?? '')) q.push(`${n}: a door belongs in openings and a bed in contents, never in details. ${d.openings?.some?.((o) => o?.type === 'door') && /_door$/.test(x.block) ? 'A door is in openings already, and stands at up 1 and 2: take this detail away.' : 'Where there?'}`);
    if (!spot(x?.from) || (x.to != null && !spot(x.to))) { q.push(`${n}: from where to where (from and to: [across, up, back]; up 0 to 40, at most 12 outside)?`); continue; }
    if (x.facing != null && !SIDES.includes(x.facing)) q.push(`${n}: which way does it face (facing: ${SIDES.join(' | ')})?`);
    if (x.half != null && !['top', 'bottom'].includes(x.half)) q.push(`${n}: the top or the bottom half (half)?`);
    if (x.axis != null && !['up', 'across', 'back'].includes(x.axis)) q.push(`${n}: which way does it lie (axis: up | across | back)?`);
    all += [0, 1, 2].reduce((v, k) => v * (Math.abs((x.to ?? x.from)[k] - x.from[k]) + 1), 1);
  }
  if (all > MOST) q.push(`The details hold ${all} blocks in all; ${MOST} is the most. What can be smaller, or be left to a design of its own?`);
}

/** An outline drawn in rows, as cells "x,z". */
export const drawnCells = (rows) => rows.flatMap((r, z) => [...r].flatMap((c, x) => (c === '#' ? [`${x},${z}`] : [])));

function footprint(f, q, shapes = SHAPES) {
  if (!f || !shapes.includes(f.shape)) { q.push(`Which footprint (footprint: {shape: ${shapes.join(' | ')}, ...})?`); return; }
  if (f.shape === 'rect' || f.shape === 'L') {
    if (!isInt(f.width, 3, 31)) q.push('How wide is it (footprint.width: 3 to 31)?');
    if (!isInt(f.depth, 3, 31)) q.push('How deep is it, front to back (footprint.depth: 3 to 31)?');
  }
  if (f.shape === 'L') {
    if (!['front_left', 'front_right', 'back_left', 'back_right'].includes(f.cut_corner)) q.push('Which corner is cut out of the L (front_left, front_right, back_left, back_right)?');
    if (!isInt(f.cut_width, 1, (f.width ?? 3) - 2)) q.push('How wide is the cut-out part of the L?');
    if (!isInt(f.cut_depth, 1, (f.depth ?? 3) - 2)) q.push('How deep is the cut-out part of the L?');
  }
  if (f.shape === 'drawn') {
    const rows = f.rows; if (!Array.isArray(rows) || !rows.every((r) => typeof r === 'string') || !isInt(rows.length, 3, 31) || !isInt(Math.max(...rows.map((r) => r.trimEnd().length)), 3, 31)) { q.push('How is it drawn (footprint.rows: 3 to 31 texts of # and spaces, each at most 31 long)?'); return; }
    const cells = new Set(drawnCells(rows)); const first = [...cells][0]; const seen = new Set([first]); const todo = [first]; const round = (k) => { const [x, z] = k.split(',').map(Number); return [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => `${x + a},${z + b}`); };
    while (todo.length) for (const n of round(todo.pop())) if (cells.has(n) && !seen.has(n)) { seen.add(n); todo.push(n); }
    if (!cells.size || seen.size < cells.size) q.push('The drawn footprint is not in one piece. How do its parts hang together?');
    else if (![...cells].some((k) => { const [x, z] = k.split(',').map(Number); return [-1, 0, 1].every((a) => [-1, 0, 1].every((b) => cells.has(`${x + a},${z + b}`))); })) q.push('The drawn footprint has no room inside: its walls take the outermost blocks. Where is it at least 3 by 3?');
  }
  if (f.shape === 'circle' && !isInt(f.diameter, 5, 31)) q.push('How wide is the round footprint (footprint.diameter: 5 to 31)?');
}
