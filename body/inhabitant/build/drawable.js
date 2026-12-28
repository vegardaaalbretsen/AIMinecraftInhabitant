// What the camera cannot draw. Its block models are of an older version of the game than the server: it drew every newer
// block as a white box with a question mark, and a character took three hundred dead leaves on its lawn for loose chests.
// Chests, beds and signs it did not draw at all, since the game draws those apart. Here each gets a shape made of
// textures it does have, or the nearest block that looks like it; what has no likeness is left out, never made up.

/** Newer blocks and what they look like, the first that fits. */
const LIKE = [
  [/^stripped_pale_oak_/, (n) => n.replace('pale_oak', 'birch')], [/pale_oak_/, (n) => n.replace('pale_oak', 'birch')], [/_shelf$/, () => 'bookshelf'],
  [/copper_bars$/, () => 'iron_bars'], [/chain$/, () => 'chain'], [/copper_lantern$/, () => 'lantern'], [/^copper_wall_torch$/, () => 'wall_torch'], [/^copper_torch$/, () => 'torch'], [/lightning_rod$/, () => 'lightning_rod'],
  [/^resin_brick_/, (n) => n.replace('resin_', '')], [/resin_bricks$/, () => 'bricks'], [/^resin_block$/, () => 'orange_concrete'], [/^(bush|firefly_bush)$/, () => 'short_grass'], [/dry_grass$/, () => 'dead_bush'],
  [/^wildflowers$/, () => 'pink_petals'], [/^pale_moss_carpet$/, () => 'moss_carpet'], [/^pale_moss_block$/, () => 'moss_block'], [/^creaking_heart$/, () => 'birch_log'],
];
const SIDES = ['down', 'up', 'north', 'south', 'west', 'east'];
const TURNS = { north: ([x, z]) => [x, z], south: ([x, z]) => [16 - x, 16 - z], east: ([x, z]) => [16 - z, x], west: ([x, z]) => [z, 16 - x] };

/** @param {Record<string, any>} states the camera's own block models @param {{name:string, boundingBox:string}[]} blocks every block of the server's version */
export function drawable(states, blocks) {
  const out = { ...states }; const first = (s) => [s?.variants && Object.values(s.variants)[0], s?.multipart?.[0]?.apply].flat().find((v) => v?.model);
  /** A box with the texture of another block on every side. */
  const box = (from, to, like) => { const t = first(states[like])?.model.elements[0]?.faces; if (!t) return null; const any = Object.values(t)[0].texture; return { from, to, faces: Object.fromEntries(SIDES.map((s) => [s, { texture: (t[s]?.texture ?? any) }])) }; };
  /** The same boxes, turned to the side it faces; they are written for one that faces north. */
  const turned = (boxes, side) => boxes.map(([f, t, like]) => { const a = TURNS[side]([f[0], f[2]]); const b = TURNS[side]([t[0], t[2]]); return box([Math.min(a[0], b[0]), f[1], Math.min(a[1], b[1])], [Math.max(a[0], b[0]), t[1], Math.max(a[1], b[1])], like); });
  const model = (elements) => ({ model: { textures: {}, elements: elements.filter(Boolean), ao: false } });
  const facing = (boxes, more = '') => Object.fromEntries(Object.keys(TURNS).map((s) => [`facing=${s}${more}`, model(turned(boxes, s))]));
  const chest = (like, band) => ({ variants: { ...facing([[[1, 0, 1], [15, 14, 15], like], [[0.8, 9, 0.8], [15.2, 10, 15.2], band], [[7, 7, 0], [9, 11, 1], 'iron_block']]) } });
  const empty = (n) => { const all = Object.values(states[n]?.variants ?? {}).flat(); return all.length > 0 && all.every((v) => !v.model?.elements?.length); };
  for (const { name: n, boundingBox } of blocks) {
    const bed = n.match(/^(.+)_bed$/); const sign = n.match(/^(.+?)(_wall)?_sign$/); const shulker = n.match(/^(?:(.+)_)?shulker_box$/);
    if (bed) out[n] = { variants: { ...facing([[[0, 3, 0], [16, 9, 16], `${bed[1]}_wool`], [[1, 9, 1], [15, 10, 8], 'white_wool'], [[0, 0, 0], [3, 3, 3], 'oak_planks'], [[13, 0, 0], [16, 3, 3], 'oak_planks']], ',part=head'), ...facing([[[0, 3, 0], [16, 9, 16], `${bed[1]}_wool`], [[0, 0, 13], [3, 3, 16], 'oak_planks'], [[13, 0, 13], [16, 3, 16], 'oak_planks']], ',part=foot') } };
    else if (/^(trapped_)?chest$/.test(n)) out[n] = chest('oak_planks', 'dark_oak_planks');
    else if (n === 'ender_chest') out[n] = chest('obsidian', 'emerald_block');
    else if (/copper_chest$/.test(n)) out[n] = chest('copper_block', 'dark_oak_planks');
    else if (shulker) out[n] = { variants: { '': model([box([0, 0, 0], [16, 16, 16], shulker[1] ? `${shulker[1]}_concrete` : 'purple_concrete')]) } };
    else if (sign && !/hanging/.test(n)) { const wood = `${sign[1] === 'pale_oak' ? 'birch' : sign[1]}_planks`; out[n] = sign[2] ? { variants: facing([[[0, 4, 14], [16, 12, 16], wood]]) } : { variants: { '': model([box([0, 8, 7], [16, 16, 9], wood), box([7, 0, 7], [9, 8, 9], wood)]) } }; }
    else if (n === 'leaf_litter') { const e = box([0, 0.2, 0], [16, 0.3, 16], 'dead_bush'); out[n] = { variants: { '': model(e ? [{ ...e, faces: { up: e.faces.up } }] : []) } }; }
    else if (!states[n] || (empty(n) && LIKE.some(([re]) => re.test(n)))) {
      const like = LIKE.find(([re]) => re.test(n))?.[1](n);
      out[n] = states[like] ?? (boundingBox === 'empty' || !states.stone ? { variants: { '': model([]) } } : states.stone);
    }
  }
  return out;
}
