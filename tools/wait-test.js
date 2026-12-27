// Waiting must keep it where it is: 45 seconds in the open, in the `dev` world far from anyone: node tools/wait-test.js
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from '../config/load.js';
const from = (f) => import(pathToFileURL(path.join(process.env.SERVER_ROOT ?? ROOT, f)).href);
const { loadConfig, lifeConfig } = await from('config/load.js'); const { rconFor } = await from('server/paper.js');
const c = loadConfig(); const life = lifeConfig(c, 'dev'); const NAME = 'Waiter'; const [X, Y, Z] = [-2400, 200, -2100];
const rcon = await rconFor(c.server, life); const cmd = (x) => rcon.command(x); const wait = (ms) => new Promise((r) => setTimeout(r, ms));
process.chdir(path.join(ROOT, 'body')); const { startBody } = await import('../body/inhabitant/body.js'); const log = console.log; console.log = () => {};
const { bot, runner, quit } = await startBody({ host: '127.0.0.1', port: life.port, name: NAME, version: c.server.minecraft_version, emit: () => {} });
const at = `${X - 8} ${Z - 8} ${X + 8} ${Z + 8}`;
try {
  await cmd(`forceload add ${at}`);
  for (let i = 0; i < 15 && !/filled/i.test(await cmd(`fill ${X - 8} ${Y} ${Z - 8} ${X + 8} ${Y} ${Z + 8} stone`)); i++) await wait(500);
  await cmd(`fill ${X - 8} ${Y + 5} ${Z - 8} ${X + 8} ${Y + 5} ${Z + 8} light`); await cmd(`spawnpoint ${NAME} ${X} ${Y + 1} ${Z}`); await cmd(`tp ${NAME} ${X}.5 ${Y + 1} ${Z}.5`); await wait(1500);
  const p = bot.entity.position.clone(); const r = await runner.run('wait', { seconds: 45 });
  log(`${r.ok && bot.entity.position.distanceTo(p) < 1 ? 'PASS' : 'FAIL'}: ${JSON.stringify(r)}, moved ${bot.entity.position.distanceTo(p).toFixed(1)} blocks`);
} catch (e) { log(e.stack); } finally {
  await cmd(`fill ${X - 8} ${Y} ${Z - 8} ${X + 8} ${Y + 5} ${Z + 8} air`); await cmd(`forceload remove ${at}`); quit(); rcon.close(); setTimeout(() => process.exit(), 600);
}
