// Search and hunt in natural ground of the `dev` world, far from anyone: node tools/hunt-test.js [x] [z] [what:direction,...]
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from '../config/load.js';
const from = (f) => import(pathToFileURL(path.join(process.env.SERVER_ROOT ?? ROOT, f)).href);
const { loadConfig, lifeConfig } = await from('config/load.js'); const { rconFor } = await from('server/paper.js');
const [X = '-1300', Z = '1700'] = process.argv.slice(2); const NAME = 'Hunter';
const c = loadConfig(); const life = lifeConfig(c, 'dev'); const rcon = await rconFor(c.server, life); const wait = (ms) => new Promise((r) => setTimeout(r, ms));
process.chdir(path.join(ROOT, 'body')); const { startBody } = await import('../body/inhabitant/body.js'); const say = console.log; console.log = () => {};
const { bot, runner, quit } = await startBody({ host: '127.0.0.1', port: life.port, name: NAME, version: c.server.minecraft_version, emit: (k, d) => { if (/damaged|death/.test(k)) say(`  ${k} ${d.cause ?? ''}`); } });
const show = (r) => say(`${r.ok ? 'PASS' : 'FAIL'} ${r.skill} ${JSON.stringify(r.args)}: ${JSON.stringify({ reason: r.reason, missing: r.missing, s: Math.round(r.ms / 1000), gained: r.gained, told: r.details?.told, killed: r.details?.killed })}${r.ok ? '' : ` ${r.message.slice(-250)}`}`);
try {
  await rcon.command(`spreadplayers ${X} ${Z} 0 20 false ${NAME}`); await wait(5000); await rcon.command(`clear ${NAME}`); await rcon.command(`give ${NAME} stone_sword`); await wait(500);
  const p = bot.entity.position.floored(); say(`at ${p}, time ${bot.time.timeOfDay}`);
  for (const [kind, tag] of [['chicken', 0], ['sheep', 0], ['cow', 1]]) await rcon.command(`execute at ${NAME} run summon ${kind} ~4 ~1 ~3${tag ? ' {CustomName:"Pet"}' : ''}`);
  await wait(1500);
  for (const animal of ['chicken', 'sheep']) show(await runner.run('hunt', { animal }));
  if (!Object.values(bot.entities).some((e) => e.name === 'cow' && e.position.distanceTo(bot.entity.position) > 12)) { const r = await runner.run('hunt', { animal: 'cow' }); say(`${r.reason === 'needs_missing' ? 'PASS' : 'FAIL'} an animal with a name is left alone: ${r.missing ?? ''}`); }
  // closed in for the night from bare ground, with a sword and nothing else, then out again
  for (const dirt of [0, 12]) {
    await rcon.command(`spreadplayers ${X} ${Z} 0 60 false ${NAME}`); await wait(4000); await rcon.command(`clear ${NAME} dirt`); if (dirt) await rcon.command(`give ${NAME} dirt ${dirt}`); await wait(400);
    show(await runner.run('shelter', { until_light: process.argv[5] === 'night' })); await wait(300);
    const q = bot.entity.position.floored(); say(`  closed in the game: ${bot.inhabitant && (await import('../body/src/agent/library/skills.js')).isSheltered(bot)}, health ${bot.health}`);
    show(await runner.run('go_to', { x: q.x + 8, y: q.y + 1, z: q.z, distance: 4 }));
  }
  if (process.argv[4] !== '-') for (const [what, direction] of (process.argv[4] ?? 'cow:east,rabbit:west').split(',').map((w) => w.split(':'))) { const r = await runner.run('search', { what, direction, distance: 100 }); show(r); say(`  now at ${bot.entity.position.floored()}`); if (r.ok) show(await runner.run('hunt', { animal: what })); }
} catch (e) { say(e.stack); } finally { await rcon.command('kill @e[type=cow,name=Pet]').catch(() => {}); quit(); rcon.close(); setTimeout(() => process.exit(), 600); }
