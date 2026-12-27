// Mining with the feet on something and the head out of the water.
//
// The path finder takes a dive for an ordinary way down, and a place to mine from may be afloat, where a dig takes
// five times as long. Mining ore, the bot then dived through flooded caves, ran out of air, and was pulled up again
// and again. While `keepDry` runs, no path takes the head under water, and ore is only mined from a place with a
// floor, which the path finder may build over air. Everything else, such as fetching clay or kelp, dives as before.
import pathfinderPkg from 'mineflayer-pathfinder';

const dryBots = new Set();
const dryWorlds = new Set();

/** Whether keeping dry is asked for when mining this: for ore and rock, not for what grows or lies in water. */
export const mineDry = (name) => /_ore$|^(coal|diamond|emerald|iron|gold|lapis_lazuli|redstone|ancient_debris|stone|cobblestone|deepslate|cobbled_deepslate|tuff|granite|diorite|andesite|obsidian)$/.test(name);

export async function keepDry(bot, run) {
  installDry();
  dryBots.add(bot); dryWorlds.add(bot.world);
  try { return await run(); } finally { dryBots.delete(bot); dryWorlds.delete(bot.world); }
}

export function installDry({ Movements, goals } = pathfinderPkg) {
  const m = Movements.prototype;
  if (m.keepsDry) return;
  m.keepsDry = true;
  const neighbors = m.getNeighbors;
  m.getNeighbors = function (node) {
    const all = neighbors.call(this, node);
    if (!dryBots.has(this.bot) || this.getBlock(node, 0, 1, 0).liquid) return all; // under water already: any way out will do
    return all.filter((to) => !this.getBlock(to, 0, 1, 0).liquid);
  };
  const g = goals.GoalLookAtBlock.prototype;
  const isEnd = g.isEnd;
  g.isEnd = function (node) {
    if (!isEnd.call(this, node)) return false;
    if (!dryWorlds.has(this.world)) return true;
    const floor = this.world.getBlock(this.pos.offset(0, 0, 0).set(Math.floor(node.x), Math.floor(node.y) - 1, Math.floor(node.z)));
    if (floor?.boundingBox === 'block') return true;
    // or it puts a block down to stand on: over air, not afloat, where it sinks while it builds
    return !!node.toPlace?.length && /air$/.test(floor?.name ?? '');
  };
}
