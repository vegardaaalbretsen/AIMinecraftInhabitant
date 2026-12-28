// Whether creatures can come out where it stands. In this version of the game they do so only where no torch or other
// light reaches at all; the sky's light keeps them away by day. Anybody sees whether a place is lit, so this is no secret.
import Vec3 from 'vec3';

const FAR = 10; const HIGH = 3;

/** @param {(p:any)=>any} blockAt @param {{x:number,y:number,z:number}} me its feet @param {boolean} day @param {(p:any)=>boolean} [sees]
 *  @returns {{spots:number, dark:number, nearest:any}} places to stand near it, how many of them creatures can come out at now, and the nearest of those */
export function darkSpots(blockAt, me, day, sees = () => true, shine = () => 0) {
  let spots = 0; let dark = 0; let nearest = null;
  for (let x = -FAR; x <= FAR; x++) for (let z = -FAR; z <= FAR; z++) for (let y = -HIGH; y <= HIGH; y++) {
    const d = Math.hypot(x, z); if (d > FAR) continue;
    const p = new Vec3(me.x + x, me.y + y, me.z + z); const b = blockAt(p);
    if (!b || b.boundingBox !== 'empty' || /water|lava/.test(b.name)) continue;
    if (blockAt(p.offset(0, 1, 0))?.boundingBox !== 'empty' || blockAt(p.offset(0, -1, 0))?.boundingBox !== 'block') continue;
    if (!sees(p.offset(0, -1, 0))) continue;
    spots++;
    if ((b.light ?? 0) > 0 || shine(p) > 0 || (day && (b.skyLight ?? 0) > 7)) continue;
    dark++; if (!nearest || d < nearest.distance) nearest = { x: p.x, y: p.y, z: p.z, distance: Math.round(d) };
  }
  return { spots, dark, nearest };
}

/** What gives light, as anybody knows. Fire that is out gives none. */
export const GLOWS = /torch$|lantern$|campfire$|^(lava|fire|glowstone|shroomlight|end_rod|glow_lichen|jack_o_lantern)$|_froglight$/;
const LEVEL = { lava: 15, fire: 15, glowstone: 15, shroomlight: 15, jack_o_lantern: 15, lantern: 15, copper_lantern: 15, sea_lantern: 15, campfire: 15, end_rod: 14, soul_torch: 10, soul_wall_torch: 10, soul_lantern: 10, soul_campfire: 10, redstone_torch: 7, redstone_wall_torch: 7, glow_lichen: 7 };

/**
 * Light spread from its sources through open blocks. The server leaves this to each player's own game: without it, a
 * torch put down here gave no light until the place was loaded anew, and they hid in the dark beside their torches.
 * @param {(p:any)=>any} blockAt @param {{x:number,y:number,z:number}[]} sources @returns {(p:any)=>number}
 */
export function glow(blockAt, sources) {
  const at = new Map(); let wave = [];
  const put = (p, l) => { const k = `${p.x},${p.y},${p.z}`; if ((at.get(k) ?? 0) >= l) return; at.set(k, l); wave.push([p, l]); };
  for (const s of sources) {
    const p = new Vec3(s.x, s.y, s.z); const b = blockAt(p); if (!b || !GLOWS.test(b.name) || String(b.getProperties?.()?.lit) === 'false') continue;
    put(p, LEVEL[b.name] ?? (/froglight/.test(b.name) ? 15 : 14));
  }
  while (wave.length) {
    const now = wave; wave = [];
    for (const [p, l] of now) {
      if (l <= 1) continue;
      for (const [x, y, z] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
        const q = p.offset(x, y, z); const b = blockAt(q); if (!b || (b.boundingBox === 'block' && !b.transparent && !/glass|leaves|slab|stairs|door|fence|_wall$|chest|_bed$/.test(b.name))) continue;
        put(q, l - 1);
      }
    }
  }
  return (p) => at.get(`${p.x},${p.y},${p.z}`) ?? 0;
}
