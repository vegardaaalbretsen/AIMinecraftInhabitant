// The photograph skill: walk to a spot with a view of x y z, look at it, and take a picture with Mindcraft's camera
// (which renders what the bot's own eyes see). The picture is saved under data/<life>/photos; the result gives the
// file. The camera costs about 350 MB while it runs, so it is started for one picture and closed again.
import pf from 'mineflayer-pathfinder';
import Vec3 from 'vec3';
import path from 'node:path';
import { mkdirSync, writeFileSync, statSync, rmSync } from 'node:fs';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', '..', '..');

/**
 * Closes the camera without destroying its GL context. Mindcraft's close() destroys the context while three.js
 * still has buffers to free, and the error that follows ends the whole process. A context left behind costs a
 * little memory per picture; pictures are rare.
 */
function closeCamera(cam) {
  cam.closed = true;
  cam.ready = false;
  clearInterval(cam.tween_timer);
  try { cam.worldView?.removeListenersFromBot(cam.bot); } catch { /* it never finished starting */ }
  for (const w of cam.viewer?.world?.workers ?? []) { try { w.terminate(); } catch { /* gone */ } }
}

/** One camera at a time on this computer, whoever's eyes they are: three at once would take a gigabyte. Returns what gives the turn back. */
async function turnForCamera(bot) {
  const lock = path.join(ROOT, 'data', '_camera.lock');
  for (let i = 0; i < 60; i++) {
    try { writeFileSync(lock, String(process.pid), { flag: 'wx' }); return () => { try { rmSync(lock); } catch { /* gone */ } }; } catch { /* somebody else is looking */ }
    try { if (Date.now() - statSync(lock).mtimeMs > 120_000) rmSync(lock); } catch { /* given back just now */ }
    if (bot.interrupt_code) throw new Error('Stopped before it had looked.'); await wait(1000);
  }
  throw new Error('It did not get to look.');
}

export const PHOTO_SKILLS = {
  look_at: {
    description: 'Step back and really look at what is at x y z, with its eyes: what it sees, what is wrong with it and how it strikes it. It walks to a spot in the open distance blocks away (default 10; for a whole building more than its width); with from_here yes it looks from where it stands, as for a room from within. For something of its own, of somebody else, or a view.',
    args: { x: 'number', y: 'number', z: 'number', distance: 'number?', from_here: 'string?' },
    timeout_s: 180, retry_when: [],
    needs: (bot, a) => (bot.blockAt(new Vec3(a.x, a.y, a.z)) ? [] : [`the place at ${a.x} ${a.y} ${a.z} to be loaded`]),
    run: async (bot, a) => {
      const target = new Vec3(a.x + 0.5, a.y + 0.5, a.z + 0.5);
      const d = a.distance ?? 10;
      // a spot at that distance, diagonal from the front if it can get there, else any side
      const from = bot.entity.position;
      const toMe = from.minus(target); toMe.y = 0;
      const base = Math.atan2(toMe.z, toMe.x);
      // a dry spot in the open at about that distance, nearest to straight in front of where it stands
      const dry = (x, z) => {
        for (let y = Math.floor(target.y) + 12; y > Math.floor(target.y) - 12; y--) {
          const b = bot.blockAt(new Vec3(x, y, z));
          if (!b || b.name === 'air' || b.name === 'cave_air') continue;
          if (b.boundingBox !== 'block' || /water|lava|leaves/.test(b.name)) return null;
          const up1 = bot.blockAt(new Vec3(x, y + 1, z)); const up2 = bot.blockAt(new Vec3(x, y + 2, z));
          return up1?.name === 'air' && up2?.name === 'air' ? new Vec3(x, y + 1, z) : null;
        }
        return null;
      };
      let placed = a.from_here === 'yes';
      if (!placed) for (const dist of [d, d + 3, d - 3, d + 6]) {
        for (const turn of [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.6, -1.6, 2.2, -2.2, 3.14]) {
          if (bot.interrupt_code) return;
          const ang = base + turn;
          const spot = dry(Math.floor(target.x + Math.cos(ang) * dist), Math.floor(target.z + Math.sin(ang) * dist));
          if (!spot) continue;
          const m = new pf.Movements(bot); m.canDig = false; m.allow1by1towers = false; m.scafoldingBlocks = []; m.liquidCost = 100;
          bot.pathfinder.setMovements(m);
          try { await bot.pathfinder.goto(new pf.goals.GoalBlock(spot.x, spot.y, spot.z)); } catch { continue; }
          if (!bot.entity.isInWater) { placed = true; break; }
        }
        if (placed) break;
      }
      if (!placed) throw new Error('No dry spot with a view found.');
      if (bot.interrupt_code) return;
      await bot.lookAt(target, true);
      const { Camera } = await import('../../src/agent/vision/camera.js');
      const dir = path.join(ROOT, 'data', bot.inhabitant?.lifeName ?? 'photos', 'photos');
      mkdirSync(dir, { recursive: true });
      const free = await turnForCamera(bot); const cam = new Camera(bot, dir, 4);
      try {
        await Promise.race([new Promise((r) => cam.once('ready', r)), wait(60_000)]);
        if (!cam.ready) throw new Error(`The camera did not start: ${cam.error?.message ?? 'timed out'}`);
        // the chunks are meshed in a worker: wait until every section is drawn (at most 30 s), then a moment more
        await wait(1500);
        await Promise.race([cam.viewer.world.waitForChunksToRender(), wait(30_000)]);
        await wait(1000);
        await bot.lookAt(target, true);
        const buf = await cam.render();
        const file = path.join(dir, `${new Date().toISOString().replace(/[:.]/g, '-')}.jpg`);
        writeFileSync(file, buf);
        a._file = file;
        return { file, from: bot.entity.position.floored(), looking_at: { x: a.x, y: a.y, z: a.z } };
      } finally { closeCamera(cam); free(); }
    },
    done: (bot, a) => !!a._file,
  },
};
