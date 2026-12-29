// Placing a block the way the design wants it, as a survival player does (prompt 02b, step 3). The game decides a
// block's state from how the player places it: stairs, doors and gates face the way the player looks; logs take
// the axis of the face clicked; a slab or stairs goes to the top half when the click is on the upper half of a
// side, or on the underside of a block. So the builder chooses the face to click and the way to look.
import Vec3 from 'vec3';

const FACES = [new Vec3(0, -1, 0), new Vec3(1, 0, 0), new Vec3(-1, 0, 0), new Vec3(0, 0, 1), new Vec3(0, 0, -1), new Vec3(0, 1, 0)];
// Yaw in Mineflayer: 0 looks north (-z), PI/2 west, PI south, -PI/2 east.
const YAW = { north: 0, west: Math.PI / 2, south: Math.PI, east: -Math.PI / 2 };
const OPPOSITE = { north: 'south', south: 'north', east: 'west', west: 'east' };
// Clicking these opens or uses them instead of placing against them.
const USES = /chest|crafting_table|furnace|smoker|_door$|_trapdoor$|fence_gate$|anvil|barrel|lever|_button$|_bed$|table$|loom|stonecutter|grindstone|bell|beacon|hopper|dispenser|dropper|shulker_box|_sign$|note_block|jukebox|repeater|comparator|composter|lectern|cake|brewing_stand|enchanting_table|ender_chest|respawn_anchor/;
export const REACH = 4.4;

const EMPTY = new Set(['air', 'cave_air', 'void_air', 'water', 'lava', 'short_grass', 'tall_grass', 'fern', 'large_fern', 'snow', 'dead_bush', 'vine', 'seagrass', 'tall_seagrass']);
export const isEmpty = (b) => !b || EMPTY.has(b.name) || (b.boundingBox === 'empty' && !/door|sign|torch|button|lever|rail|carpet|pressure_plate|banner|flower|sapling|lantern/.test(b.name));
const solid = (b) => !!b && b.boundingBox === 'block' && !USES.test(b.name);

/** The name of the item that places this block. */
/** What is in the hand for a block that is sown and not set. */
export const SOWN = { wheat: 'wheat_seeds', beetroots: 'beetroot_seeds', carrots: 'carrot', potatoes: 'potato', melon_stem: 'melon_seeds', pumpkin_stem: 'pumpkin_seeds' };
export const itemFor = (block) => SOWN[block] ?? block.replace(/_wall_(torch|sign|banner|head|skull)$/, '_$1').replace(/^wall_torch$/, 'torch');

/** Grass spreads over dirt in the light and dies where it is covered: the same block to a builder, or it never gets done. */
const SOIL = new Set(['dirt', 'grass_block']);

/** Whether the block in the world is what the design wants there: the same block, with the states it names. */
export function matches(block, want) {
  if (block && want.block === 'torch' && block.name === 'wall_torch') return true; // a torch in the drawing may hang on the wall beside it
  if (block && /_bed$/.test(want.block) && /_bed$/.test(block.name)) return true; // a bed is a bed, whatever its colour and however it lies: a finished house was refused twenty times for two white ones
  if (!block || !(block.name === want.block || (SOIL.has(block.name) && SOIL.has(want.block)))) return false;
  if (want.block === 'ladder') return true; // whichever wall it hangs on, one climbs it
  const props = block.getProperties?.() ?? {};
  for (const [k, v] of Object.entries(want.props ?? {})) if (k in props && String(props[k]) !== String(v)) return false;
  return true;
}

/** Blocks that open or are used when they are clicked: something is set against them only while crouching. */
export const OPENS = /(^|_)(chest|barrel|furnace|smoker|crafting_table|bed|campfire|anvil|smithing_table|cartography_table|enchanting_table|shulker_box|composter|loom|lectern|stonecutter|grindstone|bookshelf|brewing_stand|door|trapdoor|fence_gate)$/;

/** Which faces could place this block with the states it wants, and how to click and look. */
function ways(bot, target, want) {
  const l = waysAs(bot, target, want); if (l.length || want.block !== 'ladder') return l;
  // nothing on the side it is drawn to hang on: anybody hangs it on the wall that is there
  return ['north', 'south', 'east', 'west'].flatMap((facing) => waysAs(bot, target, { ...want, props: { facing } }));
}

/** Whether anything is there to set it against: asked from afar, before the walk. */
export const hasHold = (bot, want) => ways(bot, new Vec3(want.x, want.y, want.z), want).length > 0;

function waysAs(bot, target, want) {
  const p = want.props ?? {};
  const out = [];
  for (const face of FACES) {
    const ref = bot.blockAt(target.minus(face));
    if (!solid(ref)) continue;
    if (p.axis && ((p.axis === 'y' && face.y === 0) || (p.axis === 'x' && face.x === 0) || (p.axis === 'z' && face.z === 0))) continue;
    const half = p.half === 'top' || p.type === 'top' ? 'top' : (p.half === 'bottom' || p.type === 'bottom' ? 'bottom' : null);
    if (half === 'top' && face.y > 0) continue;   // clicking the top of a block below gives a bottom half
    if (half === 'bottom' && face.y < 0) continue; // clicking the underside of a block above gives a top half
    if (/_door$|_bed$/.test(want.block) && face.y <= 0) continue; // a door or a bed stands on the block below it
    // a ladder (and anything hung on a wall) faces away from the block it hangs on: click that block's face
    if (/^ladder$|_wall_torch$|^wall_torch$|_wall_sign$|_wall_banner$/.test(want.block) && p.facing) {
      const v = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] }[p.facing];
      if (face.y !== 0 || face.x !== v[0] || face.z !== v[1]) continue;
    }
    // the spot clicked on the face, relative to the reference block
    const delta = new Vec3(0.5 + face.x * 0.5, 0.5 + face.y * 0.5, 0.5 + face.z * 0.5);
    if (face.y === 0) delta.y = half === 'top' ? 0.8 : half === 'bottom' ? 0.2 : 0.5;
    out.push({ ref, face, delta, score: (face.y > 0 ? 0 : face.y === 0 ? 1 : 2) + (OPENS.test(ref.name) ? 5 : 0) });
  }
  return out.sort((a, b) => a.score - b.score);
}

/**
 * Places one block of the design. The bot must stand within reach. Throws when it cannot.
 * @returns {Promise<'placed'|'already'>}
 */
export async function placeOriented(bot, want, tries = 3) {
  for (let i = 1; ; i++) {
    try { return await placeOnce(bot, want); } catch (e) {
      // placed, but facing the way it looked a moment before: break it and place it again
      const now = bot.blockAt(new Vec3(want.x, want.y, want.z));
      if (i >= tries || !/^Placed /.test(e.message) || now?.name !== want.block) throw e;
      await bot.dig(now, true);
      await bot.waitForTicks(4);
    }
  }
}

const HEAD = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] };
/** The block to put down for one that comes with another: the lower half of a door, the foot of a bed. */
export function comesWith(blocks, b) {
  if (/_bed$/.test(b.block)) { const v = HEAD[b.props.facing]; return blocks.find((x) => x.block === b.block && !x.auto && x.y === b.y && x.x === b.x - v[0] && x.z === b.z - v[1]); }
  return blocks.find((x) => x.block === b.block && !x.auto && x.x === b.x && x.z === b.z && x.y === b.y - 1);
}

async function placeOnce(bot, want) {
  const target = new Vec3(want.x, want.y, want.z);
  if (matches(bot.blockAt(target), want)) return 'already';
  if (!isEmpty(bot.blockAt(target))) throw new Error(`Something is in the way at ${target}: ${bot.blockAt(target)?.name}`);
  const item = bot.inventory.items().find((i) => i.name === itemFor(want.block));
  if (!item) throw new Error(`It has no ${itemFor(want.block)} to place.`);
  const options = ways(bot, target, want);
  if (!options.length) throw new Error(`Nothing to place the ${want.block} against at ${target} the way the design wants it.`);
  const eye = bot.entity.position.offset(0, bot.entity.eyeHeight ?? 1.62, 0);
  const reachable = options.filter((o) => eye.distanceTo(o.ref.position.plus(o.delta)) <= REACH);
  if (!reachable.length) throw new Error(`The ${want.block} at ${target} is out of reach.`);
  const way = reachable[0];
  if (bot.heldItem?.name !== item.name) await bot.equip(item, 'hand');
  const facing = want.props?.facing;
  if (facing && YAW[facing] != null && !/chest|furnace|smoker|barrel|observer|piston|dispenser|dropper/.test(want.block)) {
    // stairs, doors and gates face the way the player looks
    await bot.look(YAW[facing], 0.3, true);
  } else if (facing && YAW[OPPOSITE[facing]] != null) {
    await bot.look(YAW[OPPOSITE[facing]], 0.3, true); // chests and furnaces face the player
  } else {
    await bot.lookAt(way.ref.position.plus(way.delta), true);
  }
  // Mineflayer sends a new look on its next physics tick; the click must come after the server has it, or the
  // block takes the way the bot looked before
  const crouch = OPENS.test(way.ref.name); if (crouch) bot.setControlState('sneak', true);
  try {
    await bot.waitForTicks(3);
    if (!bot.heldItem) await bot.equip(item, 'hand'); // taken out of the hand in between
    await bot._placeBlockWithOptions(way.ref, way.face, { forceLook: 'ignore', delta: way.delta, swingArm: 'right' });
  } finally { if (crouch) bot.setControlState('sneak', false); }
  const now = bot.blockAt(target);
  if (!matches(now, want)) throw new Error(`Placed ${now?.name} ${JSON.stringify(now?.getProperties?.() ?? {})} at ${target}, wanted ${want.block} ${JSON.stringify(want.props ?? {})}.`);
  // the head of a bed is told a moment after its foot; looked for at once it seemed wrong, and the bed was broken again
  if (/_bed$/.test(want.block) && facing) { const v = HEAD[facing]; for (let i = 0; i < 20 && bot.blockAt(target.offset(v[0], 0, v[1]))?.name !== want.block; i++) await bot.waitForTicks(1); }
  return 'placed';
}
