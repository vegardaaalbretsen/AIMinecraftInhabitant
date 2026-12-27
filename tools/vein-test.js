// A vein of ore of which one block shows, in the `mining` world: node tools/vein-test.js (start the server first).
// It must take the whole vein as it is uncovered, and leave ore that does not hang together with it.
import path from 'node:path';
import { loadConfig, lifeConfig, ROOT } from '../config/load.js';
import { rconFor } from '../server/paper.js';
const c = loadConfig(); const life = lifeConfig(c, 'mining'); const NAME = life.bot ?? 'Digger';
const rcon = await rconFor(c.server, life); const cmd = (x) => rcon.command(x); const wait = (ms) => new Promise((r) => setTimeout(r, ms));
process.chdir(path.join(ROOT, 'body'));
const { startBody } = await import('../body/inhabitant/body.js');
const log = console.log; console.log = () => {};
const { bot, runner, quit } = await startBody({ host: '127.0.0.1', port: life.port, name: NAME, version: c.server.minecraft_version, emit: () => {} });
const X = 1240; const Y = 180; const Z = 0;
await cmd(`forceload add ${X} ${Z} ${X + 20} ${Z + 14}`); await wait(2500);
await cmd(`fill ${X} ${Y} ${Z} ${X + 20} ${Y + 7} ${Z + 14} stone`);
await cmd(`fill ${X + 1} ${Y + 1} ${Z + 4} ${X + 6} ${Y + 3} ${Z + 10} air`); // the room it stands in
const VEIN = [[7, 2, 7, 'iron_ore'], [8, 2, 7, 'iron_ore'], [9, 2, 7, 'iron_ore'], [9, 1, 7, 'deepslate_iron_ore'], [9, 2, 8, 'deepslate_iron_ore'], [10, 2, 8, 'iron_ore'], [10, 3, 8, 'deepslate_iron_ore'],
  [11, 4, 9, 'iron_ore']]; // the last one touches the vein only by a corner: rock covers it, so it must stay unnoticed
for (const [x, y, z, n] of VEIN) await cmd(`setblock ${X + x} ${Y + y} ${Z + z} ${n}`);
await cmd(`setblock ${X + 1} ${Y + 2} ${Z + 3} iron_ore`); // another ore, showing, further away
await cmd(`clear ${NAME}`); for (const g of ['iron_pickaxe', 'cobblestone 16', 'torch 8']) await cmd(`give ${NAME} ${g}`);
await cmd(`tp ${NAME} ${X + 4.5} ${Y + 1} ${Z + 7.5} -90 0`); await wait(3000);
const left = async () => { let n = 0; for (const [x, y, z, b] of VEIN) if (/passed/i.test(await cmd(`execute if block ${X + x} ${Y + y} ${Z + z} ${b}`))) n++; return n; };
const show = async (what, r) => log(`${what}: ${r.ok ? 'ok' : r.reason} gained ${JSON.stringify(r.gained)} ${JSON.stringify(r.details ?? {})}, ${Math.round(r.ms / 1000)} s; vein blocks left in the world: ${await left()}`);
try {
  await show('collect iron, count 1', await runner.run('collect', { block: 'iron', count: 1 }));
  await show('collect iron, no count', await runner.run('collect', { block: 'iron_ore' }));
  log('the other ore is still there:', /passed/i.test(await cmd(`execute if block ${X + 1} ${Y + 2} ${Z + 3} iron_ore`)));
} catch (e) { log(e.stack); } finally {
  await cmd(`forceload remove ${X} ${Z} ${X + 20} ${Z + 14}`); quit(); rcon.close(); setTimeout(() => process.exit(), 500);
}
