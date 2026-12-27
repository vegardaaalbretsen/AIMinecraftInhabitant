// Stone by the hundred, from natural ground in the `dev` world, far from anyone: node tools/quarry-test.js [count] [x] [z]
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from '../config/load.js';
const from = (f) => import(pathToFileURL(path.join(process.env.SERVER_ROOT ?? ROOT, f)).href);
const { loadConfig, lifeConfig } = await from('config/load.js'); const { rconFor } = await from('server/paper.js');
const [count = '100', X = '-1300', Z = '1700'] = process.argv.slice(2);
const c = loadConfig(); const life = lifeConfig(c, 'dev'); const NAME = `Quarrier${process.argv[5] ?? ''}`; const rcon = await rconFor(c.server, life); const wait = (ms) => new Promise((r) => setTimeout(r, ms));
process.chdir(path.join(ROOT, 'body')); const { startBody } = await import('../body/inhabitant/body.js'); const say = console.log; console.log = () => {};
const hurt = []; const { bot, runner, quit } = await startBody({ host: '127.0.0.1', port: life.port, name: NAME, version: c.server.minecraft_version, emit: (k, d) => { if (/damaged|death|reflex_started/.test(k)) hurt.push(`${k} ${d.cause ?? d.reflex ?? ''}`); } });
try {
  await rcon.command(`spreadplayers ${X} ${Z} 0 20 false ${NAME}`); await wait(4000); await rcon.command(`clear ${NAME}`); await rcon.command(`give ${NAME} stone_pickaxe 2`); await rcon.command(`give ${NAME} dirt 4`); await wait(800);
  // the digging is tested here, not the fighting: no monsters near while it is still above ground
  const calm = setInterval(() => { for (const m of ['zombie', 'skeleton', 'creeper', 'spider', 'enderman', 'witch', 'stray']) rcon.command(`execute at ${NAME} run kill @e[type=${m},distance=..40]`).catch(() => {}); }, 2000);
  const at = bot.entity.position.floored(); const r = await runner.run('quarry', { count: Number(count) }); const end = bot.entity.position.floored();
  say(`${r.ok ? 'PASS' : 'FAIL'}: ${JSON.stringify({ reason: r.reason, seconds: Math.round(r.ms / 1000), gained: r.gained, details: r.details, message: r.ok ? '' : r.message.slice(-1500) })}\nfrom ${at} to ${end}; ${hurt.join(', ') || 'unhurt'}`);
  clearInterval(calm);
  const out = await runner.run('go_to', { x: at.x, y: at.y, z: at.z, distance: 2 }); say(`${out.ok ? 'PASS' : 'FAIL'}: out again in ${Math.round(out.ms / 1000)} s`);
} catch (e) { say(e.stack); } finally { quit(); rcon.close(); setTimeout(() => process.exit(), 600); }
