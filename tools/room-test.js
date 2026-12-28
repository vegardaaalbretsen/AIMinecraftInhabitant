// Closing rooms of a chosen size, and beds where nobody can sleep, in the `dev` world: node tools/room-test.js [x] [z]
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from '../config/load.js';
const from = (f) => import(pathToFileURL(path.join(process.env.SERVER_ROOT ?? ROOT, f)).href);
const { loadConfig, lifeConfig } = await from('config/load.js'); const { rconFor } = await from('server/paper.js');
const [X = '-1500', Z = '1480'] = process.argv.slice(2).map(Number); const NAME = 'Closer';
const c = loadConfig(); const life = lifeConfig(c, 'dev'); const rcon = await rconFor(c.server, life); const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const cmd = (s) => rcon.command(s);
process.chdir(path.join(ROOT, 'body')); const { startBody } = await import('../body/inhabitant/body.js'); const { closedSpace } = await import('../body/inhabitant/possible.js'); const say = console.log; console.log = () => {};
const { bot, runner, quit } = await startBody({ host: '127.0.0.1', port: life.port, name: NAME, version: c.server.minecraft_version, emit: () => {} });
const told = (ok, name, r) => say(`${ok ? 'PASS' : 'FAIL'} ${name} ${Math.round((r?.ms ?? 0) / 1000)} s ${r?.missing ?? ''} ${(r?.message ?? '').slice(-260).replace(/\n/g, ' ')}`);
const x = X; const z = Z; let y = 150; // a slab of ground of its own, high up, taken away afterwards
const clean = async () => { await cmd(`kill @e[type=item,distance=..40,x=${x},y=${y},z=${z}]`); await cmd(`fill ${x - 9} ${y} ${z - 9} ${x + 9} ${y + 7} ${z + 9} air`); await cmd(`fill ${x - 9} ${y - 5} ${z - 9} ${x + 9} ${y - 1} ${z + 9} dirt`); };
const carry = async (...items) => { await cmd(`clear ${NAME}`); for (const i of items) await cmd(`give ${NAME} ${i}`); await wait(600); };
const space = () => closedSpace((p) => bot.blockAt(p, false), bot.entity.position.offset(0, 0.01, 0).floored())?.cells ?? null;
const room = async (name, args, cells) => { await cmd(`tp ${NAME} ${x + 0.5} ${y} ${z + 0.5}`); await wait(700); const r = await runner.run('shelter', args); await wait(300); const s = space(); told(r.ok && s >= cells, `${name}: ${s} cells closed, ${JSON.stringify(r.details ?? {}).slice(0, 170)}`, r.ok ? { ms: r.ms } : r); };
try {
  await cmd(`gamemode survival ${NAME}`); await cmd(`tp ${NAME} ${x} ${y + 3} ${z}`); await wait(2500); await clean(); await cmd(`tp ${NAME} ${x + 0.5} ${y} ${z + 0.5}`); await wait(1500);
  await carry('cobblestone 20'); const few = await runner.run('shelter', { width: 3, length: 3 }); told(!few.ok && /more/.test(`${few.missing}`), 'too few blocks is said', few);
  await carry('cobblestone 128', 'oak_door', 'stone_pickaxe'); await room('3 by 3 with a door', { width: 3, length: 3, height: 3, block: 'cobblestone', door: 'east' }, 27);
  const doors = bot.findBlocks({ matching: (b) => b?.name === 'oak_door', maxDistance: 6, count: 4 }).length; say(`${doors === 2 ? 'PASS' : 'FAIL'} the door hangs: ${doors} halves`);
  await clean(); await carry('dirt 200'); await room('5 by 4 of dirt', { width: 5, length: 4 }, 40);
  await clean(); await carry('cobblestone 30', 'stone_shovel'); await room('two deep in the ground', { width: 2, length: 3, height: 2, down: 2 }, 12);
  await clean(); await cmd(`fill ${x - 3} ${y} ${z - 3} ${x + 3} ${y + 3} ${z + 3} stone hollow`); await cmd(`fill ${x + 3} ${y + 1} ${z} ${x + 3} ${y + 2} ${z} air`); await cmd(`setblock ${x} ${y + 3} ${z} air`); await cmd(`fill ${x - 2} ${y} ${z - 2} ${x + 2} ${y} ${z + 2} air`);
  await carry('oak_planks 8'); await room('a hut with three holes', { width: 5, length: 5, height: 3 }, 60); say(`     planks left: ${bot.inventory.items().map((i) => `${i.count} ${i.name}`)}`);
  await clean(); await carry('dirt 20'); await room('nothing given: the quick cell', {}, 2);
  // beds
  await clean(); await cmd(`fill ${x - 3} ${y} ${z - 3} ${x + 3} ${y + 3} ${z + 3} stone hollow`); await cmd(`fill ${x - 2} ${y} ${z - 2} ${x + 2} ${y} ${z + 2} air`); await carry('black_bed'); await cmd(`tp ${NAME} ${x + 0.5} ${y} ${z + 0.5}`); await wait(900);
  const wall = await runner.run('place', { block: 'black_bed', x: x + 3, y, z }); told(!wall.ok && /has room at/.test(`${wall.missing}`), 'a bed in the wall: told where there is room', wall);
  for (let i = 0; i < 9 && !((bot.time.timeOfDay > 12800) && (bot.time.timeOfDay < 21000)); i++) { await cmd('time add 3000'); await wait(1200); }
  const bed = await runner.run('place', { block: 'black_bed', x: x + 2, y, z: z + 1 }); told(bed.ok, 'a bed on the floor', bed);
  const b = bot.findBlocks({ matching: (q) => q?.name === 'black_bed', maxDistance: 8, count: 1 })[0];
  if (b) { await cmd(`setblock ${b.x} ${b.y + 1} ${b.z} oak_planks`); await wait(500); const no = await runner.run('sleep', {}); told(!no.ok && /lies right on it/.test(`${no.missing}`), 'planks on the bed: said why', no); await cmd(`setblock ${b.x} ${b.y + 1} ${b.z} air`); await wait(500); }
  const nap = runner.run('sleep', {}); let asleep = false; for (let i = 0; i < 40 && !asleep; i++) { asleep = bot.isSleeping; await wait(250); } say(`${asleep ? 'PASS' : 'FAIL'} asleep once it was free`); await runner.stop?.(); await Promise.race([nap, wait(5000)]);
} catch (e) { say(e.stack); } finally { await cmd(`fill ${x - 9} ${y - 5} ${z - 9} ${x + 9} ${y + 7} ${z + 9} air`); quit(); rcon.close(); setTimeout(() => process.exit(), 600); }
