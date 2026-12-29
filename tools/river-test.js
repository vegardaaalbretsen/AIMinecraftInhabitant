// Caught by drowned in a river, in the `dev` world: a rock wall on one side with land high behind it, a low bank two blocks off. The
// reflex gets it out onto the bank and away, instead of treading water under the wall: node tools/river-test.js [x] [z] [times] (about 30 s)
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from '../config/load.js';
const from = (f) => import(pathToFileURL(path.join(process.env.SERVER_ROOT ?? ROOT, f)).href);
const { loadConfig, lifeConfig } = await from('config/load.js'); const { rconFor } = await from('server/paper.js');
const [X = '-1500', Z = '1500', N = '2'] = process.argv.slice(2); const NAME = 'Wader';
const c = loadConfig(); const life = lifeConfig(c, 'dev'); const rcon = await rconFor(c.server, life); const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const cmd = (s) => rcon.command(s);
process.chdir(path.join(ROOT, 'body')); const { startBody } = await import('../body/inhabitant/body.js'); const skills = await import('../body/src/agent/library/skills.js'); const say = console.log; console.log = () => {};
const { bot, quit } = await startBody({ host: '127.0.0.1', port: life.port, name: NAME, version: c.server.minecraft_version, emit: () => {} });
try {
  await cmd(`gamemode creative ${NAME}`); await cmd(`spreadplayers ${X} ${Z} 0 8 false ${NAME}`); await wait(3000); const o = bot.entity.position.floored(); const Y = o.y + 40;
  const at = (x, y, z) => `${o.x + x} ${Y + y} ${o.z + z}`; const fill = (a, b, w) => cmd(`fill ${at(...a)} ${at(...b)} ${w}`);
  try {
    for (let i = 0; i < Number(N); i++) {
      await cmd('kill @e[type=drowned]'); await fill([-14, -5, -14], [14, 8, 14], 'air'); await fill([-14, -5, -14], [14, -1, 14], 'stone'); await fill([-12, -4, -2], [3, -1, 12], 'water');
      await fill([1, -4, -1], [1, 3, 3], 'stone'); await fill([2, 0, -14], [14, 3, 14], 'stone'); // the wall it hugs, and the high land behind it
      await cmd(`clear ${NAME}`); await cmd(`tp ${NAME} ${at(0, -1, 0)}`); await cmd(`gamemode survival ${NAME}`); await cmd(`effect give ${NAME} instant_health 1 5`); await wait(900);
      for (const p of [[-5, -2, 3], [-3, -3, 6]]) await cmd(`summon drowned ${at(...p)} {PersistenceRequired:1b}`);
      await wait(300); const t = Date.now(); let out = null; const watch = setInterval(() => { if (out === null && !bot.entity.isInWater && bot.entity.onGround) out = Date.now() - t; }, 100);
      const away = await skills.avoidEnemies(bot, 24, 15); clearInterval(watch); const p = bot.entity.position.floored(); const dry = !bot.entity.isInWater && bot.health > 0;
      say(`${dry && out !== null && out < 6000 ? 'PASS' : 'FAIL'} it gets out of the river: out after ${out === null ? 'never' : `${(out / 1000).toFixed(1)} s`}, ended ${dry ? 'on land' : 'in the water'} at ${p.x - o.x} ${p.y - Y} ${p.z - o.z}, health ${Math.round(bot.health)}, away ${away}, ${Math.round((Date.now() - t) / 1000)} s`);
    }
  } finally { await cmd('kill @e[type=drowned]'); await fill([-14, -5, -14], [14, 8, 14], 'air'); }
} catch (e) { say(e.stack); } finally { quit(); rcon.close(); setTimeout(() => process.exit(), 500); }
