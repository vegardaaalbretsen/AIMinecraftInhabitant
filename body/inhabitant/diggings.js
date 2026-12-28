// What it has dug out of the ground, told to the mind as it happens: from where to where, how large, how many blocks.
// It is what its own hands did. Without it a quarry of three hundred blocks left nothing behind that could be remembered.
import { GROUND, spot, underRock } from './prospect.js';

const LEAST = 12;          // blocks: less is a step in a slope or a hole for the night
const EVERY_MS = 45_000;   // told this often while it goes on, so a lost body costs little

export function installDiggings(bot, emit, now = () => Date.now()) {
  let d = null;
  const tell = () => { if (d && d.blocks >= LEAST) emit('dug_out', { from: d.from, to: d.to, x: d.x, y: d.y, z: d.z, blocks: d.blocks, under: d.under }); d = null; };
  bot.on('blockDug', (b) => {
    if (!b?.position || !GROUND.test(b.name)) return;
    const p = b.position; const me = spot(bot); const at = { x: me.x, y: me.y, z: me.z };
    if (d && ['x', 'y', 'z'].some((k) => p[k] < d[k][0] - 4 || p[k] > d[k][1] + 4)) tell(); // somewhere else now
    d ??= { from: at, x: [p.x, p.x], y: [p.y, p.y], z: [p.z, p.z], blocks: 0, under: 0, since: now() };
    for (const k of ['x', 'y', 'z']) d[k] = [Math.min(d[k][0], p[k]), Math.max(d[k][1], p[k])];
    d.to = at; d.blocks++; if (bot.blockAt && underRock(bot, p)) d.under++; // under the ground, or earth taken off in the open
    d.last = now();
  });
  const timer = setInterval(() => { if (d && (now() - d.since > EVERY_MS || now() - d.last > 10_000) && d.blocks >= LEAST) tell(); else if (d && now() - d.last > 120_000) d = null; }, 5000);
  timer.unref?.(); bot.once('end', () => { clearInterval(timer); tell(); });
  return { tell };
}
