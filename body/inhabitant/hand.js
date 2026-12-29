// What it changed by its own hand. A drawing is a wish from before; whoever stands there and takes a slab out of a wall
// so that the ladder holds knows better than the drawing. One did just that, and its own tools put the slab back in,
// time after time. What was changed by hand stays as it was made, until it is changed again or drawn anew.
import { readFileSync, writeFileSync, renameSync } from 'node:fs';

const key = (p) => `${Math.floor(p.x)},${Math.floor(p.y)},${Math.floor(p.z)}`; const EMPTY = /^(cave_|void_)?air$|^water$/; const MOST = 4000;

/** @param {{file?:string|null}} [o] */
export function handmade({ file = null } = {}) {
  let made = new Map(); try { made = new Map(file ? JSON.parse(readFileSync(file, 'utf8')) : []); } catch { /* none yet */ }
  const save = () => { if (!file) return; try { writeFileSync(`${file}.tmp`, JSON.stringify([...made].slice(-MOST))); renameSync(`${file}.tmp`, file); } catch (e) { console.error('[hand] could not save:', e.message); } };
  return {
    /** A block put down or taken out as an action of its own. @param {{x:number,y:number,z:number}} p @param {string} was @param {string} now */
    note(p, was, now) { if (was === now) return; const k = key(p); const first = made.get(k)?.was ?? was; made.delete(k); made.set(k, { was: first, now: EMPTY.test(now) ? 'air' : now }); save(); },
    at: (p) => made.get(key(p)) ?? null,
    /** A drawing in the world: where it says something else than the hand, the hand is right, unless it was drawn anew there since. */
    over(blocks, { begin = false } = {}) {
      const kept = []; const by_hand = []; let changed = false;
      for (const b of blocks) {
        const h = made.get(key(b)); const other = h && h.now !== b.block && !(h.now === 'air' && !EMPTY.test(h.was) && h.was !== b.block) && !(h.drawn && h.drawn !== b.block);
        if (!other) { kept.push(b); continue; } if (begin && !h.drawn) { h.drawn = b.block; changed = true; } by_hand.push({ x: b.x, y: b.y, z: b.z, drawn: b.block, part: b.part, now: h.now });
      }
      if (changed) save(); return { kept, by_hand };
    },
  };
}

/** @param {ReturnType<ReturnType<typeof handmade>['over']>['by_hand']} l */
export const handWords = (l) => (l?.length ? `Left as it was changed by hand since it was drawn: ${l.slice(0, 6).map((b) => `${b.now === 'air' ? 'nothing' : b.now} at ${b.x} ${b.y} ${b.z}, where the drawing has ${b.drawn} (${b.part})`).join('; ')}${l.length > 6 ? ` and ${l.length - 6} more` : ''}. as_drawn yes builds it as the drawing has it instead.` : null);
