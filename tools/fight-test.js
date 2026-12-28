// Fights a skeleton and a zombie at 12 health without armour, in the `dev` world: node tools/fight-test.js [x] [z] [times]
// Each round once with leave_at 5 and once with what `defend` does by itself. Rounds count only when it sees both.
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from '../config/load.js';
const from = (f) => import(pathToFileURL(path.join(process.env.SERVER_ROOT ?? ROOT, f)).href);
const { loadConfig, lifeConfig } = await from('config/load.js'); const { rconFor } = await from('server/paper.js');
const [X = '-1500', Z = '1480', N = '2'] = process.argv.slice(2); const NAME = 'Fighter'; const TAG = 'fightt';
const c = loadConfig(); const life = lifeConfig(c, 'dev'); const rcon = await rconFor(c.server, life); const wait = (ms) => new Promise((r) => setTimeout(r, ms));
process.chdir(path.join(ROOT, 'body')); const { startBody } = await import('../body/inhabitant/body.js'); const skills = await import('../body/src/agent/library/skills.js'); const say = console.log; console.log = () => {};
let deaths = 0; let low = 20; const body = await startBody({ host: '127.0.0.1', port: life.port, name: NAME, version: c.server.minecraft_version, emit: (k, d) => { if (k === 'death' && d.message) deaths++; if (k === 'damaged') low = Math.min(low, d.health); } });
const { hostilesNear } = await import('../body/inhabitant/helpers.js'); const { bot, runner, quit } = body; const sum = { old: [], new: [] };
try {
  for (let i = 0; i < +N; i++) for (const way of i % 2 ? ['new', 'old'] : ['old', 'new']) for (let go = 0; go < 4; go++) {
    await rcon.command(`kill @e[tag=${TAG}]`); await rcon.command(`spreadplayers ${X} ${Z} 0 40 false ${NAME}`); await wait(1500);
    await rcon.command(`clear ${NAME}`); await rcon.command(`give ${NAME} stone_sword`); await rcon.command(`give ${NAME} dirt 32`); await rcon.command(`effect give ${NAME} instant_health 1 4`); await wait(500);
    await rcon.command(`damage ${NAME} 8`); deaths = 0;
    const at = (dx, dz) => `execute at ${NAME} positioned ~${dx} ~ ~${dz} positioned over motion_blocking_no_leaves run summon`; const more = `{Tags:["${TAG}"],equipment:{head:{id:"minecraft:stone_button",count:1}`;
    await rcon.command(`${at(8, 2)} skeleton ~ ~ ~ ${more},mainhand:{id:"minecraft:bow",count:1}}}`); await rcon.command(`${at(5, -3)} zombie ~ ~ ~ ${more}}}`); 
    for (let k = 0; k < 10 && hostilesNear(bot, 16).length < 2; k++) await wait(100);
    if (hostilesNear(bot, 16).length < 2) continue; // it does not see both: no fight, so no round
    const start = bot.health; low = start; const t0 = Date.now(); let told = '';
    if (way === 'old') { const r = await runner.run('defend', { leave_at: 5 }); told = r.message; } else { const r = await runner.run('defend', {}); told = r.message; }
    while (Date.now() - t0 < 11_000 && !deaths && hostilesNear(bot, 20).length) await wait(200);
    sum[way].push(deaths ? 0 : bot.health); say(`${way}: ${start.toFixed(0)} health -> ${deaths ? 'DIED' : bot.health.toFixed(0)}, lowest ${low.toFixed(0)}. ${String(told).trim().split('\n').pop().slice(0, 90)}`); break;
  }
  for (const [w, l] of Object.entries(sum)) say(`${w}: died ${l.filter((h) => !h).length} of ${l.length}`);
} catch (e) { say(e.stack); } finally { await rcon.command(`kill @e[tag=${TAG}]`); quit(); rcon.close(); setTimeout(() => process.exit(), 600); }
