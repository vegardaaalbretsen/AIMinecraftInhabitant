// Closing in, in natural ground of the `dev` world: node tools/shelter-test.js <biome> [x] [z] [spots]
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from '../config/load.js';
const from = (f) => import(pathToFileURL(path.join(process.env.SERVER_ROOT ?? ROOT, f)).href);
const { loadConfig, lifeConfig } = await from('config/load.js'); const { rconFor } = await from('server/paper.js');
const [biome = 'snowy_taiga', X = '-1300', Z = '1700', spots = '8'] = process.argv.slice(2); const NAME = 'Burrower';
const c = loadConfig(); const life = lifeConfig(c, 'dev'); const rcon = await rconFor(c.server, life); const wait = (ms) => new Promise((r) => setTimeout(r, ms));
process.chdir(path.join(ROOT, 'body')); const { startBody } = await import('../body/inhabitant/body.js'); const { isSheltered } = await import('../body/src/agent/library/skills.js'); const say = console.log; console.log = () => {};
const { bot, runner, quit } = await startBody({ host: '127.0.0.1', port: life.port, name: NAME, version: c.server.minecraft_version, emit: () => {} });
let ok = 0;
try {
  const at = String(await rcon.command(`execute positioned ${X} 70 ${Z} run locate biome minecraft:${biome}`)); const m = at.match(/\[(-?\d+), (-?\d+|~), (-?\d+)\]/); say(at);
  for (let i = 0; i < Number(spots); i++) {
    await rcon.command(`spreadplayers ${m[1]} ${m[3]} 0 50 false ${NAME}`); await wait(3000); await rcon.command(`clear ${NAME}`); await rcon.command(`give ${NAME} dirt 25`); await rcon.command(`give ${NAME} stone_sword`); await wait(500);
    const p0 = bot.entity.position.floored(); const under = [0, -1, -2].map((d) => bot.blockAt(p0.offset(0, d, 0))?.name);
    const r = await runner.run('shelter', {}); await wait(200); const closed = isSheltered(bot); if (closed && r.ok) ok++;
    const p = bot.entity.position; const f = p.offset(0, 0.01, 0).floored(); const n = (x, y, z) => { const b = bot.blockAt(f.offset(x, y, z)); return b?.boundingBox === 'block' ? '#' : b?.name; };
    say(`${closed && r.ok ? 'PASS' : 'FAIL'} ${p0} [${under}] ${Math.round(r.ms / 1000)} s; ${r.ok ? '' : `now ${p} ground ${bot.entity.onGround}; under ${n(0, -1, 0)}; feet ${[[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, z]) => n(x, 0, z))}; head ${[[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, z]) => n(x, 1, z))}; roof ${n(0, 2, 0)}; ${r.message.slice(-300).replace(/\n/g, ' | ')}`}`);
  }
  say(`${ok} of ${spots}`);
} catch (e) { say(e.stack); } finally { quit(); rcon.close(); setTimeout(() => process.exit(), 600); }
