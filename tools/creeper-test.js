// Closing in with a creeper about, in the `dev` world: node tools/creeper-test.js [x] [z] [times]
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from '../config/load.js';
const from = (f) => import(pathToFileURL(path.join(process.env.SERVER_ROOT ?? ROOT, f)).href);
const { loadConfig, lifeConfig } = await from('config/load.js'); const { rconFor } = await from('server/paper.js');
const [X = '-1500', Z = '1480', N = '3'] = process.argv.slice(2); const NAME = 'Hisser';
const c = loadConfig(); const life = lifeConfig(c, 'dev'); const rcon = await rconFor(c.server, life); const wait = (ms) => new Promise((r) => setTimeout(r, ms));
process.chdir(path.join(ROOT, 'body')); const { startBody } = await import('../body/inhabitant/body.js'); const { isSheltered } = await import('../body/src/agent/library/skills.js'); const say = console.log; console.log = () => {};
const why = []; let reflexes = 0; let hurt = 0; const body = await startBody({ host: '127.0.0.1', port: life.port, name: NAME, version: c.server.minecraft_version, emit: (k, d) => { if (k === 'reflex_started') reflexes++; if (k === 'reflex_finished') why.push(`${String(d.said ?? '').trim().slice(0, 60)} ${Math.round(d.ms / 1000)}s`); if (k === 'damaged') why.push(`-${Math.round(d.amount)} ${d.by ?? d.cause}`); if (k === 'damaged') hurt += d.amount; } });
const { bot, runner, quit } = body;
try {
  for (let i = 0; i < +N; i++) {
    await rcon.command(`kill @e[type=creeper,tag=hiss]`); await rcon.command(`spreadplayers ${X} ${Z} 0 60 false ${NAME}`); await wait(4000);
    await rcon.command(`clear ${NAME}`); await rcon.command(`give ${NAME} dirt 16`); await rcon.command(`give ${NAME} stone_sword`); await rcon.command(`effect give ${NAME} instant_health 1 4`); await wait(400);
    const p = bot.entity.position; reflexes = 0; hurt = 0; why.length = 0;
    await rcon.command(`execute at ${NAME} run summon creeper ${Math.floor(p.x) + 7} ${Math.ceil(p.y) + 1} ${Math.floor(p.z)} {Tags:["hiss"]}`); await wait(500);
    const t0 = Date.now(); let tries = 0;
    while (!isSheltered(bot) && Date.now() - t0 < 60_000 && tries < 12) { tries++; await runner.run('shelter', {}); for (let k = 0; k < 80 && !bot.modes.isOn('self_preservation') ; k++) await wait(100); await wait(1500); }
    say(`${isSheltered(bot) ? 'PASS' : 'FAIL'} closed in: ${isSheltered(bot)}, ${Math.round((Date.now() - t0) / 1000)} s, ${tries} tries, ${reflexes} times cut off by the reflex, ${Math.round(hurt)} hurt, time ${bot.time.timeOfDay}: ${why.join('; ')}`);
  }
} catch (e) { say(e.stack); } finally { await rcon.command('kill @e[type=creeper,tag=hiss]'); quit(); rcon.close(); setTimeout(() => process.exit(), 600); }
