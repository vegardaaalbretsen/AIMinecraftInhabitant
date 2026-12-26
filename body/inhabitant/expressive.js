// The acts that let a personality show (prompt 02a): naming things, writing signs, putting things on display.
// Each follows the skill contract in skills.js. None is tied to a trait or a mood: the Planner just has more choices.
// Everything works in plain survival, with what the character carries and an anvil, sign or wall it has seen.
import * as skills from '../src/agent/library/skills.js';
import Vec3 from 'vec3';
import { inv, has, dist, near } from './helpers.js';
import { FRAMES, framesAt, frameItem, isSign, signLines, itemName } from './things.js';

const ANVILS = ['anvil', 'chipped_anvil', 'damaged_anvil'];
const SIGN_LINE = 15; // characters that fit on one line of a sign
const SIGN_LINES = 4;
const NAME_MAX = 35;  // the anvil's limit, and Mineflayer's
const FACES = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0]]; // walls first

const at = (bot, x, y, z) => bot.blockAt(new Vec3(x, y, z));
const empty = (b) => !!b && (b.boundingBox === 'empty' || ['air', 'cave_air', 'void_air'].includes(b.name));
const solid = (b) => !!b && b.boundingBox === 'block';
const seen = (bot, b) => !!b && !!bot.inhabitant?.known?.(b);
const firstItem = (bot, name) => bot.inventory.items().find((i) => i.name === name) ?? null;
const signItem = (bot) => bot.inventory.items().find((i) => /_sign$/.test(i.name)) ?? null;
const frameItemCarried = (bot) => bot.inventory.items().find((i) => FRAMES.includes(i.name)) ?? null;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Waits for an event that passes the test, or gives up after ms. */
function waitFor(bot, event, test, ms) {
  return new Promise((resolve) => {
    const on = (...a) => { if (test(...a)) { done(); resolve(a[0]); } };
    const timer = setTimeout(() => { done(); resolve(null); }, ms);
    const done = () => { clearTimeout(timer); bot.removeListener(event, on); };
    bot.on(event, on);
  });
}

/** Splits text into the lines of a sign, keeping words whole and the lines the writer gave. Null if it does not fit. */
export function toSignLines(text) {
  const out = [];
  for (const given of String(text).split('\n')) {
    let line = '';
    for (const word of given.trim().split(/\s+/).filter(Boolean)) {
      if (word.length > SIGN_LINE) return null;
      if (!line) line = word;
      else if (line.length + 1 + word.length <= SIGN_LINE) line += ` ${word}`;
      else { out.push(line); line = word; }
    }
    out.push(line);
  }
  while (out.length && !out[out.length - 1]) out.pop();
  return out.length && out.length <= SIGN_LINES ? out : null;
}

/** The open sides of a wall block where a frame could hang, nearest to the bot first. */
function openFaces(bot, wall) {
  return FACES.map(([dx, dy, dz]) => ({ face: new Vec3(dx, dy, dz), spot: wall.position.offset(dx, dy, dz) }))
    .filter((f) => empty(bot.blockAt(f.spot)) || framesAt(bot, f.spot.x, f.spot.y, f.spot.z).length)
    .sort((a, b) => dist(bot, a.spot.offset(0.5, 0.5, 0.5)) - dist(bot, b.spot.offset(0.5, 0.5, 0.5)));
}

/** An empty frame already hanging on this wall, or null. */
function emptyFrameOn(bot, wall) {
  for (const f of openFaces(bot, wall)) {
    const frame = framesAt(bot, f.spot.x, f.spot.y, f.spot.z).find((e) => !frameItem(bot, e));
    if (frame) return frame;
  }
  return null;
}

/** The frame on this wall that holds the item, or null. */
function frameWith(bot, wall, name) {
  for (const f of openFaces(bot, wall)) {
    const frame = framesAt(bot, f.spot.x, f.spot.y, f.spot.z).find((e) => frameItem(bot, e) === name);
    if (frame) return frame;
  }
  return null;
}

async function goNear(bot, p, d = 2) {
  if (dist(bot, p) > d + 1) await skills.goToPosition(bot, Math.floor(p.x), Math.floor(p.y), Math.floor(p.z), d);
}

export const EXPRESSIVE = {
  rename: {
    description: 'Give an item it carries a name, at an anvil it has seen. Costs experience levels, as for any player.',
    args: { item: 'string', name: 'string' },
    timeout_s: 90, retry_when: ['inventory'],
    needs: (bot, a) => {
      const miss = [];
      const it = firstItem(bot, a.item);
      if (!it) miss.push(`a ${a.item} in its inventory`);
      if (!a.name.trim() || a.name.length > NAME_MAX) miss.push(`a name of 1 to ${NAME_MAX} characters`);
      if (!near(bot, ANVILS, 16)) miss.push('an anvil it has seen nearby');
      if (it && a.name.trim()) {
        const Item = bot.registry.Item ?? null;
        let cost = 1;
        try { cost = (Item ?? it.constructor).anvil(it, null, false, a.name).xpCost || 1; } catch { /* keep 1 */ }
        if (bot.experience.level < cost) miss.push(`${cost} experience level${cost > 1 ? 's' : ''} (it has ${bot.experience.level})`);
      }
      return miss;
    },
    run: async (bot, a) => {
      const anvil = near(bot, ANVILS, 16);
      await goNear(bot, anvil.position, 2);
      if (bot.interrupt_code) return;
      const win = await bot.openAnvil(anvil);
      // Closing the anvil gives back whatever is still in it, so an interrupted rename loses nothing.
      try { await win.rename(firstItem(bot, a.item), a.name); } finally { try { bot.closeWindow(win); } catch { /* closed */ } }
      return { anvil: { x: anvil.position.x, y: anvil.position.y, z: anvil.position.z } };
    },
    done: (bot, a) => bot.inventory.items().some((i) => i.name === a.item && itemName(i) === a.name.trim()),
  },

  write_sign: {
    description: 'Write on a sign at x y z: a sign standing there that it can edit, or a new one placed there from a sign it carries. Up to 4 lines of about 15 characters; use \\n for a new line.',
    args: { x: 'number', y: 'number', z: 'number', text: 'string' },
    timeout_s: 60, retry_when: ['inventory'],
    needs: (bot, a) => {
      const miss = [];
      if (!toSignLines(a.text)) miss.push(`text that fits on a sign (${SIGN_LINES} lines of ${SIGN_LINE} characters)`);
      const b = at(bot, a.x, a.y, a.z);
      if (!b) return [...miss, `the spot ${a.x} ${a.y} ${a.z} to be loaded`];
      if (isSign(b)) { if (!seen(bot, b)) miss.push(`to have seen the sign at ${a.x} ${a.y} ${a.z}`); return miss; }
      if (!signItem(bot)) miss.push('a sign in its inventory');
      if (!empty(b)) miss.push(`free space at ${a.x} ${a.y} ${a.z} (there is ${b.name})`);
      const holds = FACES.some(([dx, dy, dz]) => dy <= 0 && solid(at(bot, a.x + dx, a.y + dy, a.z + dz)));
      if (!holds) miss.push(`a block below or beside ${a.x} ${a.y} ${a.z} to hold the sign`);
      return miss;
    },
    run: async (bot, a) => {
      const lines = toSignLines(a.text);
      const p = new Vec3(a.x, a.y, a.z);
      await goNear(bot, p, 2);
      if (bot.interrupt_code) return;
      // The server lets a player write only while the sign's editor is open for them: after placing it, or on a click.
      const opened = waitFor(bot, 'signOpen', (b) => b?.position?.equals(p), 4000);
      let b = bot.blockAt(p);
      if (isSign(b)) await bot.activateBlock(b);
      else await skills.placeBlock(bot, signItem(bot).name, a.x, a.y, a.z, 'bottom', true);
      if (!(await opened)) throw new Error('The sign did not open for writing. Someone may have waxed it.');
      b = bot.blockAt(p);
      bot.updateSign(b, lines.join('\n'));
      await waitFor(bot, 'blockEntityData', (blk) => blk?.position?.equals(p), 3000);
      return { lines };
    },
    done: (bot, a) => {
      const b = at(bot, a.x, a.y, a.z);
      return isSign(b) && JSON.stringify(signLines(b)) === JSON.stringify(toSignLines(a.text));
    },
  },

  display: {
    description: 'Put an item it carries on display in an item frame on the wall block at x y z, on the side facing it. Uses an empty frame already there, or hangs a frame it carries.',
    args: { item: 'string', x: 'number', y: 'number', z: 'number' },
    timeout_s: 60, retry_when: ['inventory'],
    needs: (bot, a) => {
      const miss = [];
      const wall = at(bot, a.x, a.y, a.z);
      if (!has(bot, a.item)) miss.push(`a ${a.item} in its inventory`);
      if (!wall) return [...miss, `the block at ${a.x} ${a.y} ${a.z} to be loaded`];
      if (!solid(wall)) miss.push(`a solid wall block at ${a.x} ${a.y} ${a.z} (there is ${wall.name})`);
      else if (!seen(bot, wall)) miss.push(`to have seen the block at ${a.x} ${a.y} ${a.z}`);
      else if (!openFaces(bot, wall).length) miss.push(`an open side of ${a.x} ${a.y} ${a.z} to hang a frame on`);
      else if (!emptyFrameOn(bot, wall) && !frameItemCarried(bot)) miss.push('an item_frame in its inventory');
      return miss;
    },
    run: async (bot, a) => {
      const wall = at(bot, a.x, a.y, a.z);
      let frame = emptyFrameOn(bot, wall);
      const face = frame ? null : openFaces(bot, wall).find((f) => empty(bot.blockAt(f.spot)));
      await goNear(bot, (frame ? frame.position : face.spot), 2);
      if (bot.interrupt_code) return;
      if (!frame) {
        if (!face) throw new Error('No open side left to hang a frame on.');
        await bot.equip(frameItemCarried(bot), 'hand');
        const spawned = waitFor(bot, 'entitySpawn', (e) => FRAMES.includes(e.name) && e.position.floored().equals(face.spot), 4000);
        await bot.lookAt(face.spot.offset(0.5, 0.5, 0.5), true);
        await bot.activateBlock(wall, face.face);
        frame = await spawned;
        if (!frame) throw new Error('The frame did not hang.');
        await wait(300);
      }
      if (bot.interrupt_code) return;
      await bot.equip(firstItem(bot, a.item), 'hand');
      await bot.activateEntity(frame);
      await wait(600); // the frame's metadata arrives a moment later
      const s = frame.position.floored();
      return { frame: { x: s.x, y: s.y, z: s.z } };
    },
    done: (bot, a) => { const wall = at(bot, a.x, a.y, a.z); return !!wall && !!frameWith(bot, wall, a.item); },
  },

  take_down: {
    description: 'Take an item back out of the item frame at x y z (where the frame hangs, as it perceives it). The frame stays.',
    args: { x: 'number', y: 'number', z: 'number' },
    timeout_s: 60, retry_when: ['sight'],
    needs: (bot, a) => {
      const frames = framesAt(bot, a.x, a.y, a.z);
      if (!frames.length) return [`an item frame at ${a.x} ${a.y} ${a.z} that it can see`];
      if (!frames.some((f) => frameItem(bot, f))) return [`something in the frame at ${a.x} ${a.y} ${a.z}`];
      return [];
    },
    run: async (bot, a) => {
      const frame = framesAt(bot, a.x, a.y, a.z).find((f) => frameItem(bot, f));
      const name = frameItem(bot, frame);
      await goNear(bot, frame.position, 2);
      if (bot.interrupt_code) return;
      await bot.lookAt(frame.position, true);
      bot.attack(frame); // a hit on a full frame drops the item and leaves the frame
      await wait(700);
      await skills.pickupNearbyItems(bot);
      return { item: name };
    },
    done: (bot, a, before) => {
      const full = framesAt(bot, a.x, a.y, a.z).some((f) => frameItem(bot, f));
      const now = inv(bot);
      return !full && Object.keys(now).some((k) => now[k] > (before[k] ?? 0));
    },
  },
};
