// Fair play: the body may only find blocks a player in its place could have seen (rule 7).
//
// Every block search in Mindcraft and in our skills goes through bot.findBlocks. installKnown wraps it so a block
// only matches if the bot can see it now, or saw it there before. Air is exempt: looking for free space to stand
// or place something reveals nothing.
const AIR = new Set(['air', 'cave_air', 'void_air']);
const MAX_REMEMBERED = 200_000;
const REACH = 4.5; // blocks, as far as a survival player can reach

/** @param {any} bot */
export function installKnown(bot) {
  /** "x,y,z" -> block name when last seen */
  const seen = new Map();

  const seeThrough = (b) => !b || b.boundingBox === 'empty' || b.transparent;
  /** A block buried on all six sides cannot be seen, whatever the ray says. Cheap, so it runs first. */
  const exposed = (block) => {
    const p = block.position;
    for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const n = bot.blockAt(p.offset(dx, dy, dz), false);
      if (n && seeThrough(n)) return true;
    }
    return false;
  };
  const remember = (key, name) => {
    if (seen.size >= MAX_REMEMBERED) seen.delete(seen.keys().next().value);
    seen.set(key, name);
  };

  /** Whether a player in the bot's place knows this block is there. */
  const known = (block) => {
    if (!block?.position || AIR.has(block.name)) return true;
    const key = `${block.position.x},${block.position.y},${block.position.z}`;
    if (seen.get(key) === block.name) return true;
    if (!bot.entity || !exposed(block)) return false;
    // Within arm's reach, a player can turn to see any open side of a block. The ray below aims only at the centre.
    const eye = bot.entity.position.offset(0, bot.entity.eyeHeight ?? 1.62, 0);
    if (eye.distanceTo(block.position.offset(0.5, 0.5, 0.5)) <= REACH) { remember(key, block.name); return true; }
    let visible = false;
    try { visible = !!bot.canSeeBlock(block); } catch { visible = false; }
    if (visible) remember(key, block.name);
    return visible;
  };

  const findBlocks = bot.findBlocks.bind(bot);
  bot.findBlocks = (options) => {
    const m = options.matching;
    const match = typeof m === 'function' ? m
      : Array.isArray(m) ? (b) => m.includes(b.type)
        : (b) => b.type === m;
    // Without a position, findBlocks is only asking whether a kind of block could be in a chunk section.
    return findBlocks({ ...options, matching: (b) => !!b && match(b) && (!b.position || known(b)) });
  };
  bot.inhabitant = { ...(bot.inhabitant ?? {}), known, seenCount: () => seen.size };
  return known;
}
