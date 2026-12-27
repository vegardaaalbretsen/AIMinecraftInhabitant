// The scan behind a look at the world: which kinds of blocks it knows of close by, and one of each kind further away.
// It gives what perceive.js used to get from bot.findBlocks, without making an object for every one of 60,000 blocks:
// that took a whole second, in which the body could neither move nor react.
//
// Fair play is not decided here: `known` (known.js) says of each block whether it can see it or has seen it.
import Vec3 from 'vec3';

const AIR = 1; const OPAQUE = 2; const GROUND = 4;
const FAR_TRIES = 40; // looks at one kind of block far away before it is given up for this time

/** What each block state is, read once from the registry. */
function statesOf(bot, ground) {
  const flags = []; const names = [];
  for (const b of bot.registry.blocksArray) {
    const f = (/^(air|cave_air|void_air)$/.test(b.name) ? AIR : 0) | (b.boundingBox === 'block' && !b.transparent ? OPAQUE : 0) | (ground.has(b.name) ? GROUND : 0);
    for (let id = b.minStateId; id <= b.maxStateId; id++) { flags[id] = f; names[id] = b.name; }
  }
  return { flags, names };
}
const tables = new WeakMap();

/**
 * @param {any} bot @param {{near:number, far:number, ground:Set<string>, seenAt:(x:number,y:number,z:number)=>string|undefined, known:(b:any)=>boolean}} o
 * @returns {{near:{x:number,y:number,z:number,name:string,distance:number}[], far:Record<string,{x:number,y:number,z:number,distance:number}>}}
 */
export function scan(bot, { near, far, ground, seenAt, known }) {
  if (!tables.has(bot)) tables.set(bot, statesOf(bot, ground));
  const { flags, names } = tables.get(bot);
  const me = bot.entity.position; const c = me.floored(); const minY = bot.game.minY ?? -64; const top = minY + (bot.game.height ?? 384);
  const columns = new Map();
  const column = (cx, cz) => { const k = cx * 100_003 + cz; let v = columns.get(k); if (v === undefined) columns.set(k, v = bot.world.getColumn(cx, cz) ?? null); return v; };
  const stateAt = (x, y, z) => {
    if (y < minY || y >= top) return 0;
    const s = column(x >> 4, z >> 4)?.sections[(y - minY) >> 4];
    return s ? s.data.get(((y & 15) << 8) | ((z & 15) << 4) | (x & 15)) : 0;
  };
  /** Closed in on every side: nothing can be seen of it, so it is not worth a look. */
  const buried = (x, y, z) => (flags[stateAt(x, y + 1, z)] & OPAQUE) && (flags[stateAt(x, y - 1, z)] & OPAQUE) && (flags[stateAt(x + 1, y, z)] & OPAQUE)
    && (flags[stateAt(x - 1, y, z)] & OPAQUE) && (flags[stateAt(x, y, z + 1)] & OPAQUE) && (flags[stateAt(x, y, z - 1)] & OPAQUE);
  const knows = (x, y, z, name) => {
    if (seenAt(x, y, z) === name) return true;
    if (buried(x, y, z)) return false;
    const b = bot.blockAt(new Vec3(x, y, z), false);
    return !!b && known(b);
  };

  const close = []; const kinds = new Set();
  for (let dy = -near; dy <= near; dy++) for (let dx = -near; dx <= near; dx++) {
    const rest = near * near - dy * dy - dx * dx; if (rest < 0) continue;
    const w = Math.floor(Math.sqrt(rest));
    for (let dz = -w; dz <= w; dz++) {
      const x = c.x + dx; const y = c.y + dy; const z = c.z + dz; const id = stateAt(x, y, z);
      if (!id || (flags[id] & AIR)) continue;
      const name = names[id];
      if (!knows(x, y, z, name)) continue;
      close.push({ x, y, z, name, distance: Math.hypot(x - me.x, y - me.y, z - me.z) }); kinds.add(name);
    }
  }

  // further away: only the sections whose palette holds a kind worth naming that is not close by
  const wanted = (id) => id && !(flags[id] & (AIR | GROUND)) && !kinds.has(names[id]);
  const spots = new Map(); // name -> [{x, y, z, d}]
  for (let cx = (c.x - far) >> 4; cx <= (c.x + far) >> 4; cx++) for (let cz = (c.z - far) >> 4; cz <= (c.z + far) >> 4; cz++) {
    const col = column(cx, cz); if (!col) continue;
    for (let sy = Math.max(0, (c.y - far - minY) >> 4); sy <= Math.min(col.sections.length - 1, (c.y + far - minY) >> 4); sy++) {
      const data = col.sections[sy]?.data; if (!data) continue;
      if (data.palette ? !data.palette.some(wanted) : data.value !== undefined && !wanted(data.value)) continue;
      for (let i = 0; i < 4096; i++) {
        const id = data.get(i); if (!wanted(id)) continue;
        const x = cx * 16 + (i & 15); const y = minY + sy * 16 + (i >> 8); const z = cz * 16 + ((i >> 4) & 15);
        const d = Math.hypot(x - c.x, y - c.y, z - c.z); if (d > far) continue;
        const n = names[id]; const l = spots.get(n); if (l) l.push({ x, y, z, d }); else spots.set(n, [{ x, y, z, d }]);
      }
    }
  }
  const away = {};
  for (const [name, list] of spots) {
    let tries = 0;
    for (const p of list.sort((a, b) => a.d - b.d)) {
      if (seenAt(p.x, p.y, p.z) !== name) {
        if (tries >= FAR_TRIES || buried(p.x, p.y, p.z)) continue; // still goes through what it has seen before
        tries++;
        const b = bot.blockAt(new Vec3(p.x, p.y, p.z), false); if (!b || !known(b)) continue;
      }
      away[name] = { x: p.x, y: p.y, z: p.z, distance: Math.round(Math.hypot(p.x - me.x, p.y - me.y, p.z - me.z)) }; break;
    }
  }
  return { near: close, far: away };
}
