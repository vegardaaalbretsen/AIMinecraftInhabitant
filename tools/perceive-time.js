// How long one look at the world takes, in the `dev` world: node tools/perceive-time.js [x] [z]
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from '../config/load.js';
const from = (f) => import(pathToFileURL(path.join(process.env.SERVER_ROOT ?? ROOT, f)).href);
const { loadConfig, lifeConfig } = await from('config/load.js'); const { rconFor } = await from('server/paper.js');
const [X = '-1300', Z = '1700'] = process.argv.slice(2); const NAME = 'Looker';
const c = loadConfig(); const life = lifeConfig(c, 'dev'); const rcon = await rconFor(c.server, life); const wait = (ms) => new Promise((r) => setTimeout(r, ms));
process.chdir(path.join(ROOT, 'body')); const { startBody } = await import('../body/inhabitant/body.js'); const { SEE_BLOCKS, SEE_FAR } = await import('../body/inhabitant/perceive.js'); const say = console.log; console.log = () => {};
const { bot, perceive, quit } = await startBody({ host: '127.0.0.1', port: life.port, name: NAME, version: c.server.minecraft_version, emit: () => {} });
const t = (f) => { const a = performance.now(); const r = f(); return [Math.round(performance.now() - a), r]; };
try {
  await rcon.command(`spreadplayers ${X} ${Z} 0 40 false ${NAME}`); await wait(6000);
  for (let i = 0; i < 6; i++) {
    const [first] = t(() => perceive()); const [all, p] = t(() => perceive());
    const old = {}; const [slow] = t(() => { for (const q of bot.findBlocks({ matching: (b) => !!b && !/^(air|cave_air|void_air)$/.test(b.name), maxDistance: SEE_BLOCKS, count: 60000 })) { const n = bot.blockAt(q, false).name; old[n] = (old[n] ?? 0) + 1; } });
    const oldFar = new Set(bot.findBlocks({ matching: (b) => !!b && b.name !== 'air' && !old[b.name], maxDistance: SEE_FAR, count: 400 }).map((q) => bot.blockAt(q, false).name));
    const now = Object.fromEntries(Object.entries(p.blocks).map(([k, v]) => [k, v.count])); const diff = [...new Set([...Object.keys(old), ...Object.keys(now)])].filter((k) => old[k] !== now[k]).map((k) => `${k} ${old[k]}->${now[k]}`);
    say(`first ${first} ms, again ${all} ms (old near scan alone ${slow}); near kinds ${Object.keys(old).length}, different: ${diff.join(', ') || 'none'}; far now ${Object.keys(p.far)} | old ${[...oldFar]}`);
    say(`  to dig down from: ${JSON.stringify(p.dig_from?.map((g) => [g.here ? 'here' : [g.x, g.y, g.z].join(' '), Object.entries(g.ways).map(([n, w]) => `${n} ${w.free}${w.then ? ` ${w.then}` : '+'}`).join(', ')]))}`);
    await rcon.command(`spreadplayers ${X} ${Z} 0 200 false ${NAME}`); await wait(3500); await wait(500);
  }
} catch (e) { say(e.stack); } finally { quit(); rcon.close(); setTimeout(() => process.exit(), 600); }
