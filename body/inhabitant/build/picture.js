// A design as it can be looked at, before a single block is placed: each floor from above, the front, the side and a cut
// through the middle, drawn in signs, with what the drawing itself shows: which places inside can be walked to, and
// which lie beyond the light. Nobody can judge a shape from numbers alone. No word here says whether it is beautiful.
import { compile } from './compile.js';
import { unheld } from './holds.js';

const SIGNS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnopqrstuvwxyz0123456789@&%$=+*~';
const FIXED = [[/_door$/, 'D'], [/_bed$/, 'B'], [/^ladder$/, 'H'], [/glass/, 'O'], [/torch|lantern/, 'i'], [/chest$|barrel$/, 'C']];
const OPEN = /_door$|torch|lantern|^ladder$|carpet|_sign$|_banner$|button|lever|pressure_plate|^vine$|sapling|flower|tulip|orchid|poppy|dandelion|fern|short_grass|_gate$|_trapdoor$/; // one can be where it is
const LIGHT = /torch$|lantern$|campfire$|glowstone|shroomlight|froglight|end_rod/;
const key = (x, y, z) => `${x},${y},${z}`; const parse = (k) => k.split(',').map(Number);
const WIDEST = 60;

/** @returns {{questions:string[], picture?:string}} */
export function picture(design, info) {
  const p = compile(design, { x: 0, y: 0, z: 0, facing: 'north' }, info);
  if (p.questions.length) { // only what stands inside is wrong: the rest can be looked at, and there one sees why
    const bare = design?.contents?.length ? picture({ ...design, contents: [] }, info) : null;
    return { questions: p.questions, ...(bare?.picture ? { picture: `(Without what stands in it.)\n${bare.picture}` } : {}) };
  }
  if (p.unfurnished) return { questions: ['What stands in it (contents: a list of {block, at: [across, back]}), or nothing ([])?'] };
  if (!p.blocks.length) return { questions: [], picture: 'It follows the ground, so there is nothing to see of it before it is there.' };
  const at = new Map(); for (const b of p.blocks) at.set(key(-b.x, b.y, b.z), b); // facing north, across runs west
  const all = [...at.keys()].map(parse); const span = (i) => [Math.min(...all.map((c) => c[i])), Math.max(...all.map((c) => c[i]))];
  const [x0, x1] = span(0); const [y0, y1] = span(1); const [z0, z1] = span(2);
  const signs = new Map(); const used = new Set();
  const kinds = {}; for (const b of p.blocks) if (!b.auto) kinds[b.block] = (kinds[b.block] ?? 0) + 1;
  const own = (n) => FIXED.find(([re]) => re.test(n))?.[1]; const letters = new Set(FIXED.map(([, c]) => c));
  for (const n of Object.keys(kinds).sort((a, b) => !!own(b) - !!own(a) || kinds[b] - kinds[a])) {
    const s = [own(n), letters.has(n[0].toUpperCase()) ? null : n[0].toUpperCase(), ...SIGNS].find((c) => c && !used.has(c)) ?? '?'; used.add(s); signs.set(n, s);
  }
  const sign = (b) => (b ? signs.get(b.block) ?? '?' : ' ');
  const inside = new Set(p.air.filter((a) => /^inside|loft|underground/.test(a.part ?? '')).map((a) => key(-a.x, a.y, a.z)));
  const rows = (list) => list.map((r) => `|${r.join('')}|`).join('\n');
  const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
  const out = [`Signs: ${[...signs].map(([n, s]) => `${s} ${n} (${kinds[n]})`).join(', ')}. "." is open room inside, a space is nothing. Across counts from the left, ${x0} to ${x1}; back counts from the front, ${z0} to ${z1}; up counts from the blocks of the floor itself, 0, to ${y1}: whoever stands on that floor has the feet at up 1, and its doors stand at up 1 and 2.`];
  if (x1 - x0 < WIDEST && z1 - z0 < WIDEST) {
    const base = design.kind === 'room_underground' ? [-design.depth] : range(0, (design.floors ?? 1) - 1).map((n) => n * ((design.wall_height ?? 3) + 1));
    // higher up, where only details make rooms, a floor is where many can stand
    const floors = [...base]; const top = floors.at(-1) + (design.wall_height ?? 3) + 1;
    for (let y = top; y < y1; y++) if (y - floors.at(-1) >= 3 && [...at.keys()].filter((k) => { const [x, yy, z] = parse(k); return yy === y && !at.has(key(x, y + 1, z)) && !at.has(key(x, y + 2, z)) && at.get(k).group === 'details'; }).length >= 9) floors.push(y);
    for (const f of floors) out.push(`From above, what stands at up ${f + 1}, on the floor, whose own blocks are up ${f} (front at the bottom, so the first line is back ${z1}):\n${rows(range(z0, z1).reverse().map((z) => range(x0, x1).map((x) => (at.has(key(x, f + 1, z)) ? sign(at.get(key(x, f + 1, z))) : inside.has(key(x, f + 1, z)) ? '.' : ' '))))}`);
    const first = (cells) => cells.map((k) => at.get(k)).find(Boolean);
    const ys = range(y0, y1).reverse();
    out.push(`The front, as one sees it walking up to it (the top line is up ${y1}):\n${rows(ys.map((y) => range(x0, x1).map((x) => sign(first(range(z0, z1).map((z) => key(x, y, z)))))))}`);
    out.push(`Its left side (the front is to the right):\n${rows(ys.map((y) => range(z0, z1).reverse().map((z) => sign(first(range(x0, x1).map((x) => key(x, y, z)))))))}`);
    const cx = Math.round((x0 + x1) / 2);
    out.push(`Cut through the middle, at across ${cx} (the front is to the right):\n${rows(ys.map((y) => range(z0, z1).reverse().map((z) => (at.has(key(cx, y, z)) ? sign(at.get(key(cx, y, z))) : inside.has(key(cx, y, z)) ? '.' : ' '))))}`);
  }
  const walk = design.kind === 'building' ? walkWords(at, inside) : null; if (walk) out.push(walk.words);
  const slit = {}; for (const b of p.blocks) if (b.cuts_wall) { const s = slit[`${b.block} ${b.up} ${b.part}`] ??= { block: b.block, up: b.up, part: b.part, n: 0 }; s.n++; }
  const gaps = Object.values(slit).filter((s) => s.n >= 2); if (gaps.length) out.push(`Where the outer walls are not whole: ${gaps.map((s) => `${s.n} ${s.block} (${s.part}) stand IN the wall at up ${s.up}, in place of whole blocks, and leave it half open there`).join('; ')}. The roof begins at up ${(design.floors ?? 1) * ((design.wall_height ?? 3) + 1)}.`);
  const loose = unheld(p.blocks); const questions = loose.length ? [`The ladder does not hold at up ${loose.map((b) => b.y).join(', ')}: a ladder hangs only on a whole block, and behind it there is ${[...new Set(loose.map((b) => (b.behind ? `${b.behind} (${b.of})` : 'nothing')))].join(' and ')}. What should stand behind it there?`] : [];
  return { questions, picture: out.join('\n\n'), shut: walk?.shut ?? false };
}

/** Where one can stand inside, which of it the door leads to, and how far the light reaches. */
function walkWords(at, inside) {
  const solid = (k) => { const b = at.get(k); return !!b && !OPEN.test(b.block); }; const ladder = (k) => at.get(k)?.block === 'ladder';
  const stands = ([x, y, z]) => !solid(key(x, y, z)) && !solid(key(x, y + 1, z)) && (ladder(key(x, y, z)) || ladder(key(x, y - 1, z)) || solid(key(x, y - 1, z)) || y === 1); // y 1 outside is the ground
  const doors = [...at].filter(([, b]) => /_door$/.test(b.block) && b.props?.half !== 'upper').map(([k]) => parse(k));
  const near = (c) => c[0] >= -14 && c[2] >= -14 && c[0] <= 46 && c[2] <= 46 && c[1] >= 1 && c[1] <= 44;
  // only a door one can step up to from the open leads in
  const open = doors.filter(([x, y, z]) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => { const c = [x + a, y, z + b]; return !inside.has(key(...c)) && stands(c); }));
  const seen = new Set(open.map((c) => key(...c))); const todo = [...open];
  while (todo.length) {
    const [x, y, z] = todo.pop(); const next = [];
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (const dy of [0, 1, -1, -2, -3]) {
      const c = [x + dx, y + dy, z + dz]; if (!stands(c)) continue;
      if (dy === 1 && solid(key(x, y + 2, z))) continue; if (dy < 0 && Array.from({ length: -dy }, (_, i) => key(x + dx, y - i + 1, z + dz)).some(solid)) continue;
      next.push(c); break;
    }
    if (ladder(key(x, y, z)) || ladder(key(x, y + 1, z))) next.push([x, y + 1, z]); if (ladder(key(x, y - 1, z)) || ladder(key(x, y, z))) next.push([x, y - 1, z]);
    for (const c of next) { const k = key(...c); if (!near(c) || seen.has(k) || solid(k)) continue; seen.add(k); todo.push(c); }
  }
  const spots = [...inside].map(parse).filter((c) => solid(key(c[0], c[1] - 1, c[2])) && at.get(key(c[0], c[1] - 1, c[2])).group !== 'contents' && stands(c)); if (!spots.length) return { shut: true, words: 'There is no place inside where one could stand.' };
  const by = new Map(); for (const c of spots) { const s = by.get(c[1] - 1) ?? { all: 0, reached: 0 }; s.all++; if (seen.has(key(...c))) s.reached++; by.set(c[1] - 1, s); }
  const lights = [...at].filter(([, b]) => LIGHT.test(b.block)).map(([k]) => parse(k)); const lit = new Set(lights.map((c) => key(...c))); let wave = lights;
  for (let n = 0; n < 13; n++) { const on = []; for (const [x, y, z] of wave) for (const [a, b, c] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) { const k = key(x + a, y + b, z + c); if (lit.has(k) || solid(k) || !near([x + a, y + b + 1, z + c])) continue; lit.add(k); on.push([x + a, y + b, z + c]); } wave = on; }
  const dark = spots.filter((c) => !lit.has(key(...c))).length;
  const shut = ![...by.values()].some((s) => s.reached);
  const before = shut ? doors.flatMap(([x, y, z]) => [[0, -1], [0, 1], [1, 0], [-1, 0]].flatMap(([a, b]) => [y, y + 1].map((h) => [x + a, h, z + b])).filter((c) => solid(key(...c)) && !/ wall$|corner post/.test(at.get(key(...c)).part ?? '')).map((c) => `${at.get(key(...c)).block} at [${c.join(', ')}] (${at.get(key(...c)).part})`)) : [];
  return { shut, words: `What the drawing shows of the inside: ${[...by].sort((a, b) => a[0] - b[0]).map(([y, s]) => `on the floor at up ${y} there are ${s.all} places to stand, and ${s.reached === s.all ? 'all of them can be walked to from outside' : s.reached ? `only ${s.reached} of them can be walked to from outside` : 'NONE of them can be walked to from outside'}`).join('; ')}. ${dark ? `${dark} of these ${spots.length} places lie where no light in the drawing reaches: creatures can come out there.` : 'Light reaches all of them.'}${before.length ? ` Right by the door stand: ${[...new Set(before)].slice(0, 6).join('; ')}.` : ''}` };
}
