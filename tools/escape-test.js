// Creepers and husks against someone with nothing to fight with, who keeps trying to walk past them as a mind would:
//   node tools/escape-test.js [rounds] [folder whose body to test] [platform 0-9]
// The platform is lit, so only what it summons is there. Compare versions side by side, each on its own platform: the hour matters.
// Compares two versions of the body on the same platform, high in the air and far out in the `dev` world, where nobody
// lives. What it builds and summons it takes away again. The tester respawns there, never at the others' spawn.
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from '../config/load.js';
const rounds = Number(process.argv[2] ?? 6); const root = path.resolve(process.argv[3] ?? ROOT);
const from = (f) => import(pathToFileURL(path.join(process.env.SERVER_ROOT ?? root, f)).href);
const { loadConfig, lifeConfig } = await from('config/load.js'); const { rconFor } = await from('server/paper.js');
const c = loadConfig(); const life = lifeConfig(c, 'dev'); const NAME = `Escaper${process.argv[4] ?? ''}`;
const rcon = await rconFor(c.server, life); const cmd = (x) => rcon.command(x); const wait = (ms) => new Promise((r) => setTimeout(r, ms));
process.chdir(path.join(root, 'body'));
const { startBody } = await import(pathToFileURL(path.join(root, 'body/inhabitant/body.js')).href);
const log = console.log; console.log = () => {}; console.warn = () => {}; console.error = () => {};
let deaths = 0; let how = null;
const { bot, runner, quit } = await startBody({ host: '127.0.0.1', port: life.port, name: NAME, version: c.server.minecraft_version, emit: (k, d) => { if (k === 'death' && d?.message) { deaths++; how = d.message; } } });
const spot = Number(process.argv[4] ?? 0); const X = -2400 + spot * 300; const Y = 200; const Z = -2400; const R = 31;
const box = (y0, y1, b) => cmd(`fill ${X - R} ${Y + y0} ${Z - R} ${X + R} ${Y + y1} ${Z + R} ${b}`);
const clean = async () => { await cmd(`kill @e[tag=escape${spot}]`); await cmd(`kill @e[type=item,x=${X},y=${Y},z=${Z},distance=..60]`); };
const results = [];
try {
  await cmd(`gamemode survival ${NAME}`); await cmd(`forceload add ${X - R} ${Z - R} ${X + R} ${Z + R}`); await wait(3000);
  for (let i = 0; i < 20 && !/filled/i.test(await box(-3, 0, 'dirt')); i++) await wait(1000);
  if (!/passed/i.test(await cmd(`execute if block ${X} ${Y} ${Z} dirt`))) throw new Error('the platform was not built');
  await cmd(`spawnpoint ${NAME} ${X} ${Y + 1} ${Z}`);
  for (let i = 0; i < rounds; i++) {
    await clean(); await box(-3, 0, 'dirt'); await box(1, 4, 'air'); await box(5, 5, 'light');
    await cmd(`clear ${NAME}`); await cmd(`give ${NAME} dirt 20`); await cmd(`effect give ${NAME} instant_health 1 5`);
    await cmd(`tp ${NAME} ${X - 24}.5 ${Y + 1} ${Z}.5 -90 0`); await wait(1500);
    const turn = (i * Math.PI) / 5;
    const mobs = ['creeper', 'husk', 'creeper', 'husk'];
    for (const [k, m] of mobs.entries()) await cmd(`summon ${m} ${(X + 10 * Math.cos(turn + k * 1.57)).toFixed(1)} ${Y + 1} ${(Z + 10 * Math.sin(turn + k * 1.57)).toFixed(1)} {Tags:["escape${spot}"]}`);
    const before = deaths; const t0 = Date.now(); const start = bot.time.timeOfDay; let low = 20; const did = [];
    while (Date.now() - t0 < 40_000 && deaths === before) {
      const end = (did.length % 2 ? -24 : 24);
      const r = await Promise.race([runner.run('go_to', { x: X + end, y: Y + 1, z: Z, distance: 3 }), (async () => { while (deaths === before && Date.now() - t0 < 42_000) { low = Math.min(low, bot.health); await wait(100); } return { reason: 'over' }; })()]);
      did.push(r.ok ? 'ok' : r.reason); low = Math.min(low, bot.health);
      await wait(3000); // the Planner thinks
    }
    results.push({ died: deaths > before, how: deaths > before ? how : undefined, after_s: Math.round((Date.now() - t0) / 1000), lowest_health: Math.round(low), time: start, did: did.join(' ') });
    log(JSON.stringify(results.at(-1)));
    await runner.stop(); await wait(1500);
  }
  log(`${root === ROOT ? 'this version' : root}: died in ${results.filter((r) => r.died).length} of ${results.length} rounds`);
} catch (e) { log(e.stack); } finally {
  await clean(); await box(-3, 0, 'air'); await box(1, 5, 'air');
  await cmd(`forceload remove ${X - R} ${Z - R} ${X + R} ${Z + R}`); quit(); rcon.close(); setTimeout(() => process.exit(), 800);
}
