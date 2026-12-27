// Mining beside deep water, in the `mining` world: node tools/water-test.js (start `npm run server -- mining` first).
// Iron lies on the bottom of a pool, in the pool's wall across the water, and dry but further away. It must take the
// dry one first, dig only with a floor under it, and never run short of air.
import path from 'node:path';
import { loadConfig, lifeConfig, ROOT } from '../config/load.js';
import { rconFor } from '../server/paper.js';
const c = loadConfig(); const life = lifeConfig(c, 'mining'); const NAME = life.bot ?? 'Digger';
const rcon = await rconFor(c.server, life); const cmd = (x) => rcon.command(x); const wait = (ms) => new Promise((r) => setTimeout(r, ms));
process.chdir(path.join(ROOT, 'body'));
const { startBody } = await import('../body/inhabitant/body.js');
const log = console.log; console.log = () => {};
const events = [];
const { bot, runner, quit } = await startBody({ host: '127.0.0.1', port: life.port, name: NAME, version: c.server.minecraft_version, emit: (k, d) => { if (/reflex_started|death|damaged/.test(k)) events.push(`${k} ${JSON.stringify(d).slice(0, 120)}`); } });
const X = 1200; const Y = 180; const Z = 0; // the floor to stand on is Y; the pool goes 6 down
await cmd(`forceload add ${X} ${Z} ${X + 30} ${Z + 14}`); await wait(2500);
for (const [y, block] of [[-8, 'stone'], [1, 'air']]) await cmd(`fill ${X} ${Y + y} ${Z} ${X + 30} ${Y + (y < 0 ? 0 : 5)} ${Z + 14} ${block}`);
await cmd(`fill ${X + 4} ${Y - 5} ${Z + 3} ${X + 12} ${Y} ${Z + 11} water`);
const ORES = { bottom: [X + 5, Y - 6, Z + 7], wall: [X + 13, Y, Z + 7], dry: [X + 24, Y + 1, Z + 7] };
for (const p of Object.values(ORES)) await cmd(`setblock ${p.join(' ')} iron_ore`);
await cmd(`clear ${NAME}`); for (const g of ['iron_pickaxe', 'cobblestone 32', 'cooked_beef 8']) await cmd(`give ${NAME} ${g}`);
await cmd(`effect give ${NAME} instant_health 1 9`); await cmd(`tp ${NAME} ${X + 2.5} ${Y + 1} ${Z + 7.5} -90 40`); await wait(3500);
const left = async () => { const out = []; for (const [n, p] of Object.entries(ORES)) if (/passed/i.test(await cmd(`execute if block ${p.join(' ')} iron_ore`))) out.push(n); return out; };
let air = 20; let afloat = 0; let digs = 0;
const watch = setInterval(() => { air = Math.min(air, bot.oxygenLevel ?? 20); if (bot.targetDigBlock) { digs++; if (!bot.entity.onGround) afloat++; } }, 50);
let failed = false;
try {
  for (let i = 0; i < 3; i++) {
    const t = Date.now(); const r = await Promise.race([runner.run('collect', { block: 'iron', count: 1 }), wait(40_000).then(() => ({ reason: 'still going after 40 s' }))]);
    log(`collect ${i + 1}: ${JSON.stringify(r.gained ?? {})} ${r.ok ? 'ok' : r.reason}, ${Math.round((Date.now() - t) / 1000)} s; iron left: ${(await left()).join(', ') || 'none'}; lowest air ${air}/20; ticks digging ${digs}, afloat ${afloat}; at ${bot.entity.position.floored()}`);
    if (/still going/.test(r.reason ?? '')) { log(String(r.message ?? bot.output ?? '').slice(-500)); break; }
    if (!r.ok) log(`  ${String(r.message ?? '').slice(-300)}`);
  }
} catch (e) { failed = true; log(e.stack); } finally {
  clearInterval(watch); log('events:', events.join(' | ') || 'none');
  await cmd(`forceload remove ${X} ${Z} ${X + 30} ${Z + 14}`); quit(); rcon.close(); setTimeout(() => process.exit(failed ? 1 : 0), 500);
}
