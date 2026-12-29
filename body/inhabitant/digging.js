// Breaking a single block the way anybody does: not the one under one's own feet, and knowing what hides one that cannot be seen.
import Vec3 from 'vec3';

const EMPTY = /^(air|cave_air|void_air)$/;
const SIDES = [[0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]];
const free = (b) => !!b && b.boundingBox === 'empty' && !/water|lava/.test(b.name);

/** Whether it stands on that block, with any part of its 0.6 wide body. */
export function standsOn(at, p) {
  return Math.abs(at.y - (p.y + 1)) < 0.6 && Math.abs(at.x - (p.x + 0.5)) < 0.8 && Math.abs(at.z - (p.z + 0.5)) < 0.8;
}

/** Where to stand beside a block instead of on it: firm ground next to it, the nearest first, or null. */
export function besideIt(blockAt, p, me) {
  const out = [];
  for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) for (const dy of [0, 1, -1]) {
    if (Math.max(Math.abs(dx), Math.abs(dz)) < 1) continue; const s = new Vec3(p.x + dx, p.y + 1 + dy, p.z + dz);
    const under = blockAt(s.offset(0, -1, 0)); if (under?.boundingBox !== 'block' || !free(blockAt(s)) || !free(blockAt(s.offset(0, 1, 0)))) continue;
    out.push({ s, far: Math.hypot(s.x + 0.5 - me.x, s.y - me.y, s.z + 0.5 - me.z) + (Math.max(Math.abs(dx), Math.abs(dz)) > 1 ? 0.5 : 0) });
  }
  return out.sort((a, b) => a.far - b.far)[0]?.s ?? null;
}

/** What it sees in front of a block that it cannot see, in words: only what it knows of itself. */
export function hiddenBy(bot, p) {
  const seen = bot.inhabitant?.canSeeSpot; if (!seen) return '';
  const l = SIDES.map(([x, y, z]) => new Vec3(p.x + x, p.y + y, p.z + z)).filter((n) => { const b = bot.blockAt(n, false); return b && !EMPTY.test(b.name) && seen(n); }).slice(0, 4).map((n) => `${bot.blockAt(n, false).name} at ${n.x} ${n.y} ${n.z}`);
  return l.length ? ` From here it is hidden; against it lie ${l.join(', ')}. Looking again from the same spot shows no more: it can be seen from another side, or once one of those is gone` : ' Nothing round it can be seen from here either: go closer, or to another side';
}

/** How far it goes down where a block has been: what anybody sees who looks into the hole. */
export function dropBelow(blockAt, p, most = 24) { let n = 0; while (n < most && blockAt(new Vec3(p.x, p.y - 1 - n, p.z))?.boundingBox === 'empty') n++; return n; }
