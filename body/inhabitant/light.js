// Whether creatures can come out where it stands. In this version of the game they do so only where no torch or other
// light reaches at all; the sky's light keeps them away by day. Anybody sees whether a place is lit, so this is no secret.
import Vec3 from 'vec3';

const FAR = 10; const HIGH = 3;

/** @param {(p:any)=>any} blockAt @param {{x:number,y:number,z:number}} me its feet @param {boolean} day @param {(p:any)=>boolean} [sees]
 *  @returns {{spots:number, dark:number, nearest:any}} places to stand near it, how many of them creatures can come out at now, and the nearest of those */
export function darkSpots(blockAt, me, day, sees = () => true) {
  let spots = 0; let dark = 0; let nearest = null;
  for (let x = -FAR; x <= FAR; x++) for (let z = -FAR; z <= FAR; z++) for (let y = -HIGH; y <= HIGH; y++) {
    const d = Math.hypot(x, z); if (d > FAR) continue;
    const p = new Vec3(me.x + x, me.y + y, me.z + z); const b = blockAt(p);
    if (!b || b.boundingBox !== 'empty' || /water|lava/.test(b.name)) continue;
    if (blockAt(p.offset(0, 1, 0))?.boundingBox !== 'empty' || blockAt(p.offset(0, -1, 0))?.boundingBox !== 'block') continue;
    if (!sees(p.offset(0, -1, 0))) continue;
    spots++;
    if ((b.light ?? 0) > 0 || (day && (b.skyLight ?? 0) > 7)) continue;
    dark++; if (!nearest || d < nearest.distance) nearest = { x: p.x, y: p.y, z: p.z, distance: Math.round(d) };
  }
  return { spots, dark, nearest };
}
