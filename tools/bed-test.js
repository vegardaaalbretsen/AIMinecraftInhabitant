// Sleeping, putting things away and fighting back, in the `dev` world, at night: node tools/bed-test.js [x] [z]
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from '../config/load.js';
const from = (f) => import(pathToFileURL(path.join(process.env.SERVER_ROOT ?? ROOT, f)).href);
const { loadConfig, lifeConfig } = await from('config/load.js'); const { rconFor } = await from('server/paper.js');
const [X = '-1500', Z = '1480'] = process.argv.slice(2); const NAME = 'Sleeper';
const c = loadConfig(); const life = lifeConfig(c, 'dev'); const rcon = await rconFor(c.server, life); const wait = (ms) => new Promise((r) => setTimeout(r, ms));
process.chdir(path.join(ROOT, 'body')); const { startBody } = await import('../body/inhabitant/body.js'); const say = console.log; console.log = () => {};
const { bot, runner, quit } = await startBody({ host: '127.0.0.1', port: life.port, name: NAME, version: c.server.minecraft_version, emit: (k, d) => { if (/damaged|death|slept/.test(k)) say(`  ${k} ${JSON.stringify(d).slice(0, 120)}`); } });
const told = (ok, name, r) => say(`${ok ? 'PASS' : 'FAIL'} ${name} ${Math.round(r.ms / 1000)} s ${r.reason ?? ''} ${r.missing ?? ''} ${r.message.slice(-160).replace(/\n/g, ' ')}`);
try {
  await rcon.command(`spreadplayers ${X} ${Z} 0 30 false ${NAME}`); await wait(4000); await rcon.command(`clear ${NAME}`);
  const { x, y, z } = bot.entity.position.floored(); const Y = y + 40; // a lit box of its own, high up, taken away afterwards
  const box = (block) => rcon.command(`fill ${x - 5} ${Y - 1} ${z - 5} ${x + 5} ${Y + 4} ${z + 5} ${block}`);
  try {
    await box('glass hollow'); await rcon.command(`tp ${NAME} ${x} ${Y} ${z}`);
    for (const i of ['white_bed', 'chest', 'stone_sword', 'cobblestone 90', 'dirt 20', 'coal 5', 'cooked_mutton 3']) await rcon.command(`give ${NAME} ${i}`);
    await wait(1500);
    say(`time ${bot.time.timeOfDay}`);
    await runner.run('place', { block: 'chest', x: x + 2, y: Y, z });
    const s = await runner.run('store', { item: 'all', keep: 'white_bed, stone_sword, cooked_mutton' });
    told(s.ok && bot.inventory.items().length === 3, `store all, left with ${bot.inventory.items().map((i) => i.name)}`, s);
    await rcon.command(`summon zombie ${x - 4} ${Y} ${z - 4} {Tags:["bedtest"],PersistenceRequired:1b,equipment:{head:{id:"minecraft:iron_helmet",count:1}}}`); await wait(500);
    const d = await runner.run('defend', {}); told(d.ok, `defend, health ${Math.round(bot.health)}`, d);
    // a corner with one free side of four, he standing on the spot, and then one with none
    for (const [dx, dz] of [[-3, 0], [-1, 0], [-2, -1]]) await rcon.command(`setblock ${x + dx} ${Y} ${z + dz} dirt`);
    await wait(400); const none = await runner.run('place', { block: 'white_bed', x: x - 2, y: Y + 9, z: z }); told(!none.ok, 'no bed in the air', none);
    await rcon.command(`tp ${NAME} ${x - 1.5} ${Y} ${z + 0.5}`); await wait(500);
    const b = await runner.run('place', { block: 'white_bed', x: x - 2, y: Y, z }); told(b.ok, 'bed placed', b);
    const sleeping = runner.run('sleep', {}); let asleep = false;
    for (let i = 0; i < 40 && !asleep; i++) { asleep = bot.isSleeping; await wait(250); }
    say(`${asleep ? 'PASS' : 'FAIL'} asleep`);
    await wait(2000); await runner.stop?.(); 
    const r = await Promise.race([sleeping, wait(8000).then(() => null)]); if (r) told(r.ok, `got up when told to, slept in ${JSON.stringify(r.details?.bed)}`, r); else say('FAIL did not get up');
  } finally { await rcon.command('kill @e[tag=bedtest]'); await box('air'); }
} catch (e) { say(e.stack); } finally { quit(); rcon.close(); setTimeout(() => process.exit(), 600); }
