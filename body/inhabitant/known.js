// Fair play: the one place that answers "could a player have noticed this?" (rule 7).
//
// Blocks. Every block search in Mindcraft and in our skills goes through bot.findBlocks. It is wrapped here, so a
// block only matches if the bot can see it now, or saw it there before. Air is exempt: looking for free space to
// stand or place something reveals nothing.
//
// Creatures and things. Mindcraft and Mineflayer look for them by listing bot.entities. That list is wrapped here,
// so listing it gives only those the bot notices. Looking one up by its id still works: that is how the code
// follows a creature it already noticed, and how packets reach the right entity.
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';

const AIR = new Set(['air', 'cave_air', 'void_air']);
const MAX_REMEMBERED = 200_000;
const SEE_ENTITY = 64;      // blocks: beyond this it notices no creature
const KEEP_NOTICED = 3000;  // ms: a creature that just slipped behind a tree is not forgotten at once
const RECHECK = 150;        // ms: how long one look at a creature counts
const DROP_NOTICED = 30_000; // ms: how long it knows of the drops of a block it broke itself
// Too common to be worth keeping over a restart.
const COMMON = /^(stone|dirt|grass_block|sand|gravel|water|deepslate|andesite|diorite|granite|tuff|netherrack|sandstone|snow|snow_block|ice|packed_ice|powder_snow|short_grass|tall_grass|bedrock|.*_leaves)$/;
const FACES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

const seeThrough = (b) => !b || b.boundingBox === 'empty' || b.transparent;
/** What a look passes through: air, water, plants, glass. Leaves and everything solid stop it. */
const stopsLook = (b, iter) => !!b?.shapes?.length && !/glass|barrier/.test(b.name) && b.boundingBox !== 'empty' && !!iter.intersect(b.shapes, b.position);

const headOf = (bot) => bot.entity.position.offset(0, bot.entity.eyeHeight ?? 1.62, 0);

/** The first block that stops a look from its eyes toward a point, or null. */
function lookStop(bot, head, target, extra = 0) {
  const dir = target.minus(head);
  const range = dir.norm();
  if (range < 0.05) return null;
  return bot.world.raycast(head, dir.scaled(1 / range), range + extra, stopsLook);
}

/** Whether it can see one of the open sides of a block. A side turned away, or open only to a space behind a wall, does not count. */
export function canSeeBlockSide(bot, block) {
  const head = headOf(bot);
  const p = block.position;
  const middle = p.offset(0.5, 0.5, 0.5);
  if (seeThrough(block)) { // a torch, a plant, water: is anything in front of it?
    const hit = lookStop(bot, head, middle);
    return !hit || hit.position.equals(p);
  }
  for (const [dx, dy, dz] of FACES) {
    const face = middle.offset(dx * 0.5, dy * 0.5, dz * 0.5);
    if ((head.x - face.x) * dx + (head.y - face.y) * dy + (head.z - face.z) * dz <= 0) continue; // turned away
    if (!seeThrough(bot.blockAt(p.offset(dx, dy, dz), false))) continue; // covered
    // The middle of the side, and near its corners when it is close enough to lean and look.
    const spots = head.distanceTo(middle) > 8 ? [[0, 0]] : [[0, 0], [0.4, 0.4], [-0.4, 0.4], [0.4, -0.4], [-0.4, -0.4]];
    for (const [a, b] of spots) {
      const at = dx ? face.offset(0, a, b) : dy ? face.offset(a, 0, b) : face.offset(a, b, 0);
      const hit = lookStop(bot, head, at, 0.05);
      if (!hit || hit.position.equals(p)) return true;
    }
  }
  return false;
}

/** Whether nothing stands between its eyes and the middle or the head of a creature. */
export function canSeeEntity(bot, head, e) {
  const h = e.height ?? 1;
  for (const target of [e.position.offset(0, h * 0.9, 0), e.position.offset(0, h * 0.5, 0)]) {
    try { if (!lookStop(bot, head, target)) return true; } catch { return true; } // the chunk is not there yet
  }
  return false;
}

/** @param {any} bot @param {{file?:string|null}} [o] file: where notable blocks are kept over a restart */
export function installKnown(bot, { file = null } = {}) {
  /** "dimension:x,y,z" -> block name when last seen */
  const seen = new Map();
  if (file && existsSync(file)) { try { for (const [k, v] of Object.entries(JSON.parse(readFileSync(file, 'utf8')))) seen.set(k, v); } catch { /* start with an empty memory */ } }
  const keyOf = (p) => `${bot.game?.dimension ?? ''}:${p.x},${p.y},${p.z}`;
  let changed = false;
  const remember = (key, name) => {
    if (seen.size >= MAX_REMEMBERED) seen.delete(seen.keys().next().value);
    seen.set(key, name);
    if (!COMMON.test(name)) changed = true;
  };
  const save = () => {
    if (!file || !changed) return;
    changed = false;
    try {
      writeFileSync(`${file}.tmp`, JSON.stringify(Object.fromEntries([...seen].filter(([, n]) => !COMMON.test(n)).slice(-20_000))));
      renameSync(`${file}.tmp`, file);
    } catch (e) { console.error('[known] could not save:', e.message); }
  };

  /** Whether a player in the bot's place knows this block is there. */
  const known = (block) => {
    if (!block?.position || AIR.has(block.name)) return true;
    const key = keyOf(block.position);
    if (seen.get(key) === block.name) return true;
    if (!bot.entity) return false;
    let visible = false;
    try { visible = canSeeBlockSide(bot, block); } catch { visible = false; }
    if (visible) remember(key, block.name);
    return visible;
  };
  /** Whether it can look into this spot, whatever is there. For telling "it is empty" from "it has not seen it". */
  const canSeeSpot = (pos) => {
    const b = bot.blockAt(pos, false);
    if (!b) return false;
    if (!AIR.has(b.name)) return known(b);
    try { return !lookStop(bot, headOf(bot), pos.offset(0.5, 0.5, 0.5)); } catch { return false; }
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

  // ---- creatures and things
  const looks = new Map(); // entity id -> {at: last look, seen: last time in sight}
  const broke = [];        // where it broke a block itself, and when
  bot.on?.('diggingCompleted', (b) => { broke.push({ p: b.position, t: Date.now() }); if (broke.length > 50) broke.shift(); });
  bot.on?.('entityGone', (e) => looks.delete(e?.id));

  /** Whether a player in its place notices this creature, player or thing. */
  const notices = (e) => {
    if (!bot.entity || e === bot.entity) return true;
    if (!e?.position) return false;
    // Mineflayer itself matches the player list to players this way. Our skills check sight for players themselves.
    if (e.type === 'player') return true;
    const now = Date.now();
    let l = looks.get(e.id);
    if (!l) looks.set(e.id, l = { at: 0, seen: 0 });
    if (now - l.at >= RECHECK) {
      l.at = now;
      if (e.position.distanceTo(bot.entity.position) <= SEE_ENTITY && canSeeEntity(bot, headOf(bot), e)) l.seen = now;
      else if (e.name === 'item' && broke.some((b) => now - b.t < DROP_NOTICED && b.p.distanceTo(e.position) < 3)) l.seen = now;
    }
    return now - l.seen < KEEP_NOTICED;
  };
  const guard = (raw) => new Proxy(raw, { ownKeys: (t) => Reflect.ownKeys(t).filter((k) => notices(t[k])) });
  let raw = bot.entities ?? {}; let guarded = guard(raw);
  Object.defineProperty(bot, 'entities', { configurable: true, enumerable: true, get: () => guarded, set: (v) => { raw = v; guarded = guard(raw); looks.clear(); } });

  if (file) {
    const timer = setInterval(save, 30_000); timer.unref?.();
    bot.once?.('end', () => { clearInterval(timer); save(); });
  }
  bot.inhabitant = { ...(bot.inhabitant ?? {}), known, canSeeSpot, notices, saveKnown: save, seenCount: () => seen.size };
  return known;
}
