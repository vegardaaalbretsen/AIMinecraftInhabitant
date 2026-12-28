// Thinking twice. Two things anybody stops at for a moment before doing them: taking what somebody else has put there,
// and digging a second way down beside the one that is there. It is said once, with what is known; chosen again, it is
// done. Nothing is forbidden here (rule 2), and what it does instead is its own choice.
import { diggings, putItself, othersPlaces } from './places.js';
import { placesByKind } from './kinds.js';

const THEIRS = /(_bed|chest|barrel|_door|furnace|smoker|crafting_table|_sign)$/;
const NEAR = 48;           // blocks: a mine this close is the one to go on with
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z); const near = (a, b, r) => flat(a, b) <= r && Math.abs(a.y - b.y) <= r;

/** @param {any} log @param {string} skill @param {any} a @param {{where?:any, furniture?:any[]}} s @returns {{key:string, words:string}|null} */
export function secondThought(log, skill, a, { where, furniture = [] } = {}) {
  if (skill === 'dig' && [a.x, a.y, a.z].every(Number.isFinite)) {
    const others = othersPlaces(log).flatMap((p) => [...p.things].map(([k, block]) => { const [x, y, z] = k.split(',').map(Number); return { x, y, z, block, who: [...p.who] }; }));
    const t = [...furniture.map((f) => ({ x: f.x, y: f.y, z: f.z, block: f.name ?? f.block, who: others.find((o) => near(o, f, 1))?.who ?? [] })), ...others].find((o) => THEIRS.test(o.block ?? '') && o.x === a.x && o.y === a.y && o.z === a.z);
    if (t && !putItself(log, t)) return { key: `theirs ${a.x} ${a.y} ${a.z}`, words: `the ${t.block} at ${a.x} ${a.y} ${a.z} was not put there by it. It is somebody else's${t.who.length ? `; ${t.who.join(' and ')} ${t.who.length > 1 ? 'have' : 'has'} been seen by it` : ''}, and who comes home to it finds it gone. ask can find out whose it is, and whether it may be had. If it takes it all the same, choose dig again` };
  }
  if (skill === 'dig_way' && a.slope === 'down') {
    const from = ['x', 'y', 'z'].every((k) => Number.isFinite(a[k])) ? a : where; if (from?.x == null) return null;
    if (diggings(log).some((h) => h.ends.some((e) => near(e, from, 4)))) return null; // on from an end of its own
    const m = placesByKind(log).filter((o) => o.kind === 'mine' && flat(o, from) <= NEAR).sort((p, q) => q.blocks - p.blocks)[0];
    if (m) return { key: 'way down', words: `this would be a new way down, and it has a mine already${m.name ? `, "${m.name}"` : ''}: ${m.blocks} blocks are dug there, and its deepest end is at ${Math.round(m.x)} ${Math.round(m.y)} ${Math.round(m.z)}, ${Math.round(flat(m, from))} blocks from here. dig_way with that x y z walks there and digs on, deeper or to any side, and gives the same stone. If it wants another way down here all the same, choose this again` };
  }
  return null;
}
