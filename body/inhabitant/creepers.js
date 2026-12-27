// No path leads past a creeper it can see when there is another way: a step costs more the closer it comes to one.
// The pathfinder knows blocks only, and led him into a creeper's reach on the way to somewhere else.
import pathfinderPkg from 'mineflayer-pathfinder';

const REACH = 8;

/** What a step onto this block costs extra, with creepers at these places. */
export function creeperCost(p, creepers) {
  let cost = 0;
  if (p) for (const c of creepers) cost = Math.max(cost, (REACH - Math.hypot(p.x + 0.5 - c.x, p.y - c.y, p.z + 0.5 - c.z)) * 3);
  return cost;
}

/** @param {(bot:any) => {x:number,y:number,z:number}[]} creepersSeen  the creepers it can see now */
export function roundCreepers(creepersSeen) {
  const proto = pathfinderPkg.Movements.prototype;
  if (proto.roundCreepers) return;
  const step = proto.exclusionStep;
  let at = 0; let who = null; let seen = [];
  proto.exclusionStep = function (block) {
    if (who !== this.bot || Date.now() - at > 250) { who = this.bot; at = Date.now(); seen = this.bot.entity ? creepersSeen(this.bot) : []; }
    return step.call(this, block) + (seen.length ? creeperCost(block?.position, seen) : 0);
  };
  proto.roundCreepers = true;
}
