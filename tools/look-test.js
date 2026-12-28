// Does it see what is wrong? A hut with a hole in its wall, no door and a pillar beside it, in the `dev` world, a real picture and one
// real model call: node tools/look-test.js [character] [x] [z] (about 1 min)
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { readFileSync } from 'node:fs';
import { ROOT } from '../config/load.js';
const home = process.env.SERVER_ROOT ?? ROOT; const from = (f) => import(pathToFileURL(path.join(home, f)).href);
const { loadConfig, lifeConfig, loadEnv } = await from('config/load.js'); const { rconFor } = await from('server/paper.js');
const { IdunTransport } = await import('../mind/idun.js'); const { ModelQueue } = await import('../mind/queue.js'); const { EventLog } = await import('../mind/log.js'); const { look, lookWords } = await import('../mind/looking.js');
const [who = 'D', X = '-1420', Z = '1550'] = process.argv.slice(2); const NAME = 'Onlooker'; const say = console.log;
const config = { ...loadConfig(), roles: JSON.parse(readFileSync(path.join(ROOT, 'config', 'config.json'), 'utf8')).roles }; const life = lifeConfig(config, 'dev'); const rcon = await rconFor(config.server, life); const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const cmd = (s) => rcon.command(s);
loadEnv(); const log = new EventLog(':memory:', { lifeId: 'look-test', where: () => null }); const queue = new ModelQueue({ config, transport: new IdunTransport({ baseUrl: config.idun.base_url, apiKey: process.env[config.idun.key_env] }), log });
const sheet = readFileSync(path.join(ROOT, 'characters', `${who}.md`), 'utf8');
process.chdir(path.join(ROOT, 'body')); const { startBody } = await import('../body/inhabitant/body.js'); console.log = () => {};
const { bot, runner, quit } = await startBody({ host: '127.0.0.1', port: life.port, name: NAME, version: config.server.minecraft_version, emit: () => {} });
const memory = () => Math.round(process.memoryUsage().rss / 1e6);
try {
  await cmd(`gamemode creative ${NAME}`); await cmd(`spreadplayers ${X} ${Z} 0 8 false ${NAME}`); await wait(3500); const o = bot.entity.position.floored(); const Y = o.y + 30;
  const fill = (a, b, w) => cmd(`fill ${o.x + a[0]} ${Y + a[1]} ${o.z + a[2]} ${o.x + b[0]} ${Y + b[1]} ${o.z + b[2]} ${w}`);
  try {
    await fill([-14, -1, -14], [14, -1, 14], 'grass_block'); await fill([-4, 0, -9], [4, 4, -3], 'cobblestone hollow'); await fill([0, 0, -3], [0, 1, -3], 'air'); await fill([2, 1, -3], [3, 2, -3], 'air'); await fill([7, 0, -4], [7, 6, -4], 'dirt'); await fill([-9, 0, -4], [-9, 0, -4], 'chest[facing=south]'); await fill([-7, 0, -2], [-7, 0, -2], 'red_bed[part=foot,facing=north]'); await fill([-7, 0, -3], [-7, 0, -3], 'red_bed[part=head,facing=north]'); await fill([1, 0, 0], [6, 0, 3], 'leaf_litter'); await fill([10, 0, -3], [10, 1, -3], 'pale_oak_planks');
    await cmd(`tp ${NAME} ${o.x} ${Y} ${o.z + 8}`); await cmd(`gamemode survival ${NAME}`); await wait(2500);
    const at = { x: o.x, y: Y + 2, z: o.z - 6 }; const r = await runner.run('look_at', { ...at, distance: 14 }); say(r.ok ? `picture ${r.details.file}, from ${JSON.stringify(r.details.from)}, ${Math.round(r.ms / 1000)} s, ${memory()} MB` : `FAIL no picture: ${r.reason} ${r.message.slice(-300)}`);
    if (r.ok) { const t = Date.now(); const l = await look(queue, { name: 'the one looking', sheet, from: r.details.from, at, facts: 'It has finished building it.', there: null }, r.details.file); const all = JSON.stringify(l.wrong); say(`${Math.round((Date.now() - t) / 1000)} s\n${lookWords(l)}`); say(`${/gap|hole|missing|open/i.test(all) ? 'PASS' : 'FAIL'} sees that the wall is open`); say(`${/door/i.test(all) ? 'PASS' : 'FAIL'} sees that there is no door`); say(`${/pillar|tower|column|dirt|post/i.test(all) ? 'PASS' : 'FAIL'} sees the pillar`); say(`${/chest|crate|box/i.test(l.sees + all) && /bed/i.test(l.sees + all) ? 'PASS' : 'FAIL'} sees the chest and the bed that stand outside`); say(`${!l.content ? 'PASS' : 'FAIL'} is not content`); }
  } finally { await fill([-14, -1, -14], [14, 8, 14], 'air'); }
} catch (e) { say(e.stack); } finally { quit(); rcon.close(); setTimeout(() => process.exit(), 600); }
