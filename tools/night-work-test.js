// Work while closed in, in the `dev` world: node tools/night-work-test.js [x] [z]
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from '../config/load.js';
const from = (f) => import(pathToFileURL(path.join(process.env.SERVER_ROOT ?? ROOT, f)).href);
const { loadConfig, lifeConfig } = await from('config/load.js'); const { rconFor } = await from('server/paper.js');
const [X = '-1500', Z = '1480'] = process.argv.slice(2); const NAME = 'Nightworker';
const c = loadConfig(); const life = lifeConfig(c, 'dev'); const rcon = await rconFor(c.server, life); const wait = (ms) => new Promise((r) => setTimeout(r, ms));
process.chdir(path.join(ROOT, 'body')); const { startBody } = await import('../body/inhabitant/body.js'); const { isSheltered } = await import('../body/src/agent/library/skills.js'); const say = console.log; console.log = () => {};
const { formatPerception } = await import('../mind/prompts.js'); const { bot, runner, perceive, quit } = await startBody({ host: '127.0.0.1', port: life.port, name: NAME, version: c.server.minecraft_version, emit: (k, d) => { if (/damaged|death/.test(k)) say(`  ${k} ${d.cause ?? ''}`); } });
try {
  await rcon.command(`spreadplayers ${X} ${Z} 0 30 false ${NAME}`); await wait(4000); await rcon.command(`clear ${NAME}`);
  for (const i of ['stone_pickaxe 2', 'dirt 12', 'spruce_log 4', 'stick 2', 'crafting_table', 'furnace', 'coal 2', 'mutton 3', 'torch 4']) await rcon.command(`give ${NAME} ${i}`); await wait(600);
  // getting closed in is not what is tested: until it is, it is kept alive, and healed once
  for (let i = 0; i < 5 && !isSheltered(bot); i++) { await rcon.command(`effect give ${NAME} instant_health 1 4`); await runner.run('shelter', {}); }
  if (!isSheltered(bot)) throw new Error('never closed in: nothing tested');
  await rcon.command(`effect give ${NAME} instant_health 1 4`); await rcon.command(`effect give ${NAME} saturation 1 4`); await wait(500);
  say(`closed in at ${bot.entity.position.floored()}, health ${Math.round(bot.health)}, time ${bot.time.timeOfDay}`);
  for (const [skill, args] of [['craft', { item: 'spruce_planks', count: 2 }], ['craft', { item: 'wooden_sword' }], ['smelt', { item: 'mutton', count: 2 }], ['dig_way', { direction: 'north', slope: 'down', length: 6 }], ['dig_way', { direction: 'east', length: 4, width: 3, height: 3, count: 20 }]]) {
    const r = await runner.run(skill, args); const p = bot.entity.position.floored();
    say(`${r.ok ? 'PASS' : 'FAIL'} ${skill} ${JSON.stringify(args)} ${Math.round(r.ms / 1000)} s ${JSON.stringify(r.gained ?? {})} ${r.ok ? '' : `${r.reason} ${r.missing ?? ''}`} ${isSheltered(bot) ? '' : r.message.slice(-300)} at ${p}, closed in: ${isSheltered(bot)}, sky ${bot.blockAt(p)?.skyLight}, ${JSON.stringify(r.details ?? {}).slice(0, 160)}`);
  }
  const t0 = performance.now(); const p = perceive(); const ms = Math.round(performance.now() - t0);
  say(`${p.closed_space || p.walled_in ? 'PASS' : 'FAIL'} it is told that the hall it dug is closed\n${formatPerception(p, null)}\n(one look: ${ms} ms)`);
} catch (e) { say(e.stack); } finally { quit(); rcon.close(); setTimeout(() => process.exit(), 600); }
