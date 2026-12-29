// The photograph skill: walk to a spot with a view of x y z, look at it, and take a picture with Mindcraft's camera
// (which renders what the bot's own eyes see). The picture is saved under data/<life>/photos; the result gives the
// file. The camera costs about 350 MB while it runs, so it runs in a process of its own, for one picture.
import pf from 'mineflayer-pathfinder';
import Vec3 from 'vec3';
import path from 'node:path';
import { fork } from 'node:child_process';
import { mkdirSync, writeFileSync, statSync, rmSync } from 'node:fs';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', '..', '..');

const NEAR = 4; // chunks drawn round it

/** Sends what stands round it to a process that draws it and ends (camera-child.js); the file is there when this returns. */
export async function draw(bot, file) {
  const e = bot.entity; const cx = Math.floor(e.position.x / 16); const cz = Math.floor(e.position.z / 16); const at = (p) => ({ x: p.x, y: p.y, z: p.z });
  const columns = []; for (let x = cx - NEAR; x <= cx + NEAR; x++) { for (let z = cz - NEAR; z <= cz + NEAR; z++) { const c = bot.world.getColumn(x, z); if (c) columns.push({ x, z, json: c.toJson() }); } await wait(0); }
  const child = fork(path.join(ROOT, 'body', 'inhabitant', 'build', 'camera-child.js'), [], { cwd: path.join(ROOT, 'body'), serialization: 'advanced', stdio: ['ignore', 'ignore', 'ignore', 'ipc'], windowsHide: true });
  let end; try {
    const answer = new Promise((r) => { child.once('message', r); child.once('error', (x) => r({ ok: false, error: x.message })); child.once('exit', (code) => r({ ok: false, error: `it ended with ${code}` })); });
    child.send({ username: bot.username, version: bot.version, distance: NEAR, file, columns, entity: { position: at(e.position), height: e.height, yaw: e.yaw, pitch: e.pitch },
      entities: Object.values(bot.entities).filter((x) => x !== e && x.position).map((x) => ({ id: x.id, name: x.name, position: at(x.position), width: x.width, height: x.height, username: x.username })) });
    const given = await Promise.race([answer, new Promise((r) => { end = setInterval(() => { if (bot.interrupt_code) r({ ok: false, error: 'stopped before it had looked' }); }, 300); }), wait(100_000).then(() => ({ ok: false, error: 'timed out' }))]);
    if (!given.ok) throw new Error(`The camera gave no picture: ${given.error}`);
  } finally { clearInterval(end); if (child.exitCode === null) child.kill(); }
}

/** One camera at a time on this computer, whoever's eyes they are: three at once would take a gigabyte. Returns what gives the turn back. */
export async function turnForCamera(bot) {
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
    description: 'Step back and really look at what is at x y z, with its eyes: what it sees, what is wrong with it and how it strikes it. It walks to a spot in the open distance blocks away (default 10; for a whole building more than its width); with from_here yes it looks from where it stands, as for a room from within; with whole yes it takes in everything that stands and lies there as one place, and not one thing (some 25 blocks away). For something of its own, of somebody else, or a view.',
    args: { x: 'number', y: 'number', z: 'number', distance: 'number?', from_here: 'string?', whole: 'string?' },
    timeout_s: 180, retry_when: [],
    needs: (bot, a) => (bot.blockAt(new Vec3(a.x, a.y, a.z)) ? [] : [`the place at ${a.x} ${a.y} ${a.z} to be loaded`]),
    run: async (bot, a) => {
      const target = new Vec3(a.x + 0.5, a.y + 0.5, a.z + 0.5);
      const d = a.distance ?? (a.whole === 'yes' ? 26 : 10);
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
      const dir = path.join(ROOT, 'data', bot.inhabitant?.lifeName ?? 'photos', 'photos');
      mkdirSync(dir, { recursive: true });
      const free = await turnForCamera(bot);
      try {
        await bot.lookAt(target, true);
        const file = path.join(dir, `${new Date().toISOString().replace(/[:.]/g, '-')}.jpg`);
        await draw(bot, file);
        a._file = file;
        return { file, from: bot.entity.position.floored(), looking_at: { x: a.x, y: a.y, z: a.z } };
      } finally { free(); }
    },
    done: (bot, a) => !!a._file,
  },
};
