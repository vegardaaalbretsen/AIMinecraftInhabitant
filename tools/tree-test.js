// Fells trees in the `dev` world and counts what is left standing: node tools/tree-test.js [x] [z] [log] [trees]
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from '../config/load.js';
const from = (f) => import(pathToFileURL(path.join(process.env.SERVER_ROOT ?? ROOT, f)).href);
const { loadConfig, lifeConfig } = await from('config/load.js'); const { rconFor } = await from('server/paper.js');
const [X = '-1500', Z = '1480', LOG = 'spruce_log', N = '4'] = process.argv.slice(2); const NAME = 'Lumberer';
const c = loadConfig(); const life = lifeConfig(c, 'dev'); const rcon = await rconFor(c.server, life); const wait = (ms) => new Promise((r) => setTimeout(r, ms));
process.chdir(path.join(ROOT, 'body')); const { startBody } = await import('../body/inhabitant/body.js'); const { splitVein } = await import('../body/inhabitant/vein.js'); const say = console.log; console.log = () => {};
const { bot, runner, quit } = await startBody({ host: '127.0.0.1', port: life.port, name: NAME, version: c.server.minecraft_version, emit: () => {} });
/** What really stands there, seen or not: only for counting. */
const logs = (at, r = 40) => { const out = []; for (let y = -20; y < 40; y++) for (let x = -r; x <= r; x++) for (let z = -r; z <= r; z++) { const p = at.offset(x, y, z); if (bot.world.getBlock(p)?.name === LOG) out.push(p); } return out; };
try {
  await rcon.command(`effect give ${NAME} resistance 600 4`); await rcon.command(`spreadplayers ${X} ${Z} 0 30 false ${NAME}`); await wait(6000); await rcon.command(`clear ${NAME}`); await rcon.command(`give ${NAME} stone_axe`); await rcon.command(`give ${NAME} dirt 16`); await wait(500);
  for (let i = 0; i < +N; i++) {
    const me = bot.entity.position.floored(); const all = logs(me);
    const near = bot.findBlocks({ matching: (b) => b?.name === LOG, maxDistance: 32, count: 200 }).sort((a, b) => a.distanceTo(me) - b.distanceTo(me))[0];
    if (!near) { say('no tree in sight'); break; }
    const tree = splitVein([near], all).vein; const r = await runner.run('collect', { block: LOG, count: 1 });
    const left = tree.filter((p) => bot.world.getBlock(p)?.name === LOG).length;
    say(`${left ? 'FAIL' : 'PASS'} tree of ${tree.length} at ${near}: ${left} left standing, gained ${r.gained?.[LOG] ?? 0}, ${Math.round(r.ms / 1000)} s, ${r.details?.told ?? r.reason} ${left ? r.message.slice(-200).replace(/\n/g, ' | ') : ''}`);
  }
} catch (e) { say(e.stack); } finally { quit(); rcon.close(); setTimeout(() => process.exit(), 600); }
