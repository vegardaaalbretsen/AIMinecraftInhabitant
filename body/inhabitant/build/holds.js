// What Minecraft itself allows of a drawing and of a block put down: what a thing hangs on, and where a wall is not
// whole. It is told, and nobody is kept from anything that can stand: a gap may be meant.
const HALF = /_slab$|_stairs$|_fence$|_fence_gate$|_wall$|_pane$|glass_pane|iron_bars|trapdoor$|_door$|_bed$|chest$|ladder$|torch$|lantern$|carpet$|_sign$|_banner$|button$|lever$|pressure_plate$|vine$|sapling$|flower|_path$|farmland|cactus|campfire$|chain$|scaffolding|leaves$/;
/** Whether a block fills its whole space, so that a ladder or a torch hangs on its side. */
export const whole = (name) => !!name && !/^(cave_|void_)?air$|^water$|^lava$|^short_|^tall_|snow$/.test(name) && !HALF.test(name);
const BACK = { north: [0, 1], south: [0, -1], east: [-1, 0], west: [1, 0] };
const key = (x, y, z) => `${x},${y},${z}`;

/** Ladders of a drawing with nothing behind them that holds them. @param {{x:number,y:number,z:number,block:string,props?:any}[]} blocks */
export function unheld(blocks) {
  // the high side of stairs is a whole face
  const at = new Map(blocks.map((b) => [key(b.x, b.y, b.z), b])); const out = [];
  for (const b of blocks) { const d = b.block === 'ladder' && BACK[b.props?.facing]; if (!d) continue; const h = at.get(key(b.x + d[0], b.y, b.z + d[1])); if (!whole(h?.block) && !(/_stairs$/.test(h?.block ?? '') && h.props?.facing === b.props.facing)) out.push({ ...b, behind: h?.block ?? null, of: h?.part ?? null }); }
  return out;
}

/** Why a thing would not stay where it was put, from what is round it, or null. @param {any} bot */
export function whyNotHeld(bot, name, p) {
  const n = (x, y, z) => bot.blockAt(p.offset(x, y, z), false)?.name; const sides = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, z]) => n(x, 0, z)); const under = n(0, -1, 0); const about = [...new Set(sides.filter((s) => s && !/air$/.test(s)))].join(', ') || 'only air';
  if (name === 'ladder' && !sides.some(whole)) return `A ladder hangs on the side of a whole block and on nothing else. Beside this place there is ${about}`;
  if (/torch$/.test(name) && !sides.some(whole) && !whole(under) && !/_fence$|_wall$|_slab$|_stairs$|glass/.test(under ?? '')) return `A torch stands on a whole block or hangs on the side of one. Beside this place there is ${about}, and under it ${under ?? 'nothing'}`;
  const over = n(0, 1, 0); if (/_door$/.test(name) && over && !/air$/.test(over)) return `A door is two blocks high, and over this place there is ${over}`;
  if (/_door$/.test(name) && !whole(under)) return `A door stands on a whole block, and under this place there is ${under ?? 'nothing'}`;
  if (/sapling$|flower|tulip|poppy|dandelion|orchid|allium|daisy/.test(name) && !/dirt$|grass_block|podzol|mud|moss|farmland/.test(under ?? '')) return `A plant stands on earth or grass, and under this place there is ${under ?? 'nothing'}`;
  return null;
}
