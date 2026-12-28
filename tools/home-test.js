// Walls and a roof round things that stand there already, in the `dev` world: node tools/home-test.js [x] [z]
// A bed, a chest with something in it and a furnace stand on a high platform; the builder has to go round them.
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from '../config/load.js';
const from = (f) => import(pathToFileURL(path.join(process.env.SERVER_ROOT ?? ROOT, f)).href);
const { loadConfig, lifeConfig } = await from('config/load.js'); const { rconFor } = await from('server/paper.js');
const { describeHome } = await import('../mind/own.js');
const [X = '-1500', Z = '1480'] = process.argv.slice(2); const NAME = 'Sleeper';
const c = loadConfig(); const life = lifeConfig(c, 'dev'); const rcon = await rconFor(c.server, life); const wait = (ms) => new Promise((r) => setTimeout(r, ms));
process.chdir(path.join(ROOT, 'body')); const { startBody } = await import('../body/inhabitant/body.js'); const say = console.log; console.log = () => {};
const { bot, runner, quit, room, survey, perceive } = await startBody({ host: '127.0.0.1', port: life.port, name: NAME, version: c.server.minecraft_version, emit: (k, d) => { if (/damaged|death/.test(k)) say(`  ${k} ${JSON.stringify(d).slice(0, 120)}`); } });
const told = (ok, name, more = '') => say(`${ok ? 'PASS' : 'FAIL'} ${name} ${more}`);
try {
  await rcon.command(`spreadplayers ${X} ${Z} 0 30 false ${NAME}`); await wait(4000); await rcon.command(`clear ${NAME}`);
  const { x, y, z } = bot.entity.position.floored(); const Y = y + 40;
  const fill = (block, h) => rcon.command(`fill ${x - 8} ${Y - 10} ${z - 8} ${x + 8} ${Y + h} ${z + 8} ${block}`);
  try {
    await fill('dirt', 0); await rcon.command(`tp ${NAME} ${x} ${Y + 1} ${z + 4}`);
    // the corner is x-3 z+3 and the front faces south: walls run from x-3 to x+3 and z-3 to z+3, the floor lies at Y
    await rcon.command(`setblock ${x} ${Y + 1} ${z - 2} white_bed[part=head,facing=north]`); await rcon.command(`setblock ${x} ${Y + 1} ${z - 1} white_bed[part=foot,facing=north]`);
    await rcon.command(`setblock ${x + 2} ${Y + 1} ${z - 2} chest{Items:[{Slot:0b,id:"minecraft:coal",count:7}]}`); await rcon.command(`setblock ${x - 2} ${Y + 1} ${z - 2} furnace`);
    for (const i of ['cobblestone 640', 'oak_door 1', 'dirt 32', 'iron_pickaxe 1', 'stone_pickaxe[damage=100] 1', 'copper_ingot 5', 'crafting_table 1']) await rcon.command(`give ${NAME} ${i}`);
    await wait(2500); const bed = { x, y: Y + 1, z: z - 1 };
    const p = perceive(); told(p.wear?.stone_pickaxe === 31 && p.wear?.iron_pickaxe === 250, 'tool wear', JSON.stringify(p.wear));
    await runner.run('look_around', {}); perceive();
    const before = room(bed); told(before.loaded && !before.closed && !before.roof && before.outside.length === 2, 'seen as open', describeHome({ ...before, ...bed }));
    const cr = await runner.run('craft', { item: 'copper_helmet' }); told(cr.ok, 'a helmet that goes straight on its head', cr.reason ?? '');
    const design = { kind: 'building', purpose: 'a test', footprint: { shape: 'rect', width: 7, depth: 7 }, floors: 1, wall_height: 3, roof: { shape: 'flat', battlements: false }, roof_access: false,
      materials: { walls: 'cobblestone', floor: 'cobblestone', foundation: 'cobblestone', roof: 'cobblestone', door: 'oak_door' }, symmetry: 'none', openings: [{ type: 'door', wall: 'front', at: 'center' }], decoration: [] };
    const site = { design, x: x - 3, y: Y, z: z + 3, facing: 'south' };
    const s = survey(site); told(s.inside?.length === 3 && !s.breaks.length, 'survey names what stays', JSON.stringify([s.inside, s.breaks]));
    const off = survey({ ...site, x: x - 4 }); told(off.breaks?.some((b) => b.block === 'chest'), 'survey names what a wall would break', JSON.stringify(off.breaks));
    const b = await runner.run('build', site); told(b.ok, `build ${Math.round(b.ms / 1000)} s`, `${b.reason ?? ''} ${JSON.stringify(b.details).slice(0, 300)}`);
    await wait(500); const after = room(bed); told(after.closed && after.door && after.inside.length === 2 && !after.outside.length, 'seen as a closed room', describeHome({ ...after, ...bed }));
    told(/Items/.test(await rcon.command(`data get block ${x + 2} ${Y + 1} ${z - 2}`)) && /coal/.test(await rcon.command(`data get block ${x + 2} ${Y + 1} ${z - 2} Items`)), 'the chest still holds its coal');
  } finally { await fill('air', 7); await rcon.command(`kill @e[type=item,x=${x},y=${Y},z=${z},distance=..20]`); }
} catch (e) { say(e.stack); } finally { quit(); rcon.close(); setTimeout(() => process.exit(), 600); }
