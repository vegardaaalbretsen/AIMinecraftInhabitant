// Draws one picture in a process of its own, and ends. The graphics context of a camera can not be given back while the
// process lives (freeing it ends the process), so each look left some hundred MB behind in the body: after three it held 900.
// The body sends what stands around it and where its eyes are; nothing here can act, or see more than was sent.
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { EventEmitter } from 'node:events';
import { Vec3 } from 'vec3';
const require = createRequire(import.meta.url);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (m) => new Promise((r) => process.send(m, r));
process.on('disconnect', () => process.exit()); // whoever asked is gone

process.once('message', async (m) => {
  try {
    const { Camera } = await import('../../src/agent/vision/camera.js');
    const columns = new Map(m.columns.map((c) => [`${c.x},${c.z}`, c.json])); const vec = (p) => new Vec3(p.x, p.y, p.z);
    const bot = Object.assign(new EventEmitter(), {
      username: m.username, version: m.version, registry: require('prismarine-registry')(m.version),
      entity: { ...m.entity, position: vec(m.entity.position) }, entities: Object.fromEntries(m.entities.map((e) => [e.id, { ...e, position: vec(e.position) }])),
      world: { getColumnAt: async (p) => { const json = columns.get(`${Math.floor(p.x / 16)},${Math.floor(p.z / 16)}`); return json ? { toJson: () => json } : null; }, raycast: () => null },
    });
    const cam = new Camera(bot, '.', m.distance);
    await Promise.race([new Promise((r) => cam.once('ready', r)), wait(60_000)]);
    if (!cam.ready) throw new Error(`The camera did not start: ${cam.error?.message ?? 'timed out'}`);
    // the chunks are meshed in a worker: wait until every section is drawn (at most 30 s), then a moment more
    await wait(1500); await Promise.race([cam.viewer.world.waitForChunksToRender(), wait(30_000)]); await wait(1000);
    writeFileSync(m.file, await cam.render());
    await say({ ok: true });
  } catch (e) { await say({ ok: false, error: String(e?.message ?? e) }); }
  process.exit();
});
