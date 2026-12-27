// Small skills in the game, on a platform in the `dev` world far from anyone: waiting keeps it where it is, an enderman in
// front of it stays calm, eating counts as eaten, and a design in the character's own words is built. node tools/wait-test.js
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from '../config/load.js';
const from = (f) => import(pathToFileURL(path.join(process.env.SERVER_ROOT ?? ROOT, f)).href);
const { loadConfig, lifeConfig } = await from('config/load.js'); const { rconFor } = await from('server/paper.js');
const c = loadConfig(); const life = lifeConfig(c, 'dev'); const NAME = 'Waiter'; const [X, Y, Z] = [-2400, 200, -2100];
const rcon = await rconFor(c.server, life); const cmd = (x) => rcon.command(x); const wait = (ms) => new Promise((r) => setTimeout(r, ms));
process.chdir(path.join(ROOT, 'body')); const { startBody } = await import('../body/inhabitant/body.js'); const log = console.log; console.log = () => {};
const { bot, runner, quit } = await startBody({ host: '127.0.0.1', port: life.port, name: NAME, version: c.server.minecraft_version, emit: () => {} });
const at = `${X - 8} ${Z - 8} ${X + 8} ${Z + 8}`;
try {
  await cmd(`forceload add ${at}`);
  for (let i = 0; i < 15 && !/filled/i.test(await cmd(`fill ${X - 8} ${Y} ${Z - 8} ${X + 8} ${Y} ${Z + 8} stone`)); i++) await wait(500);
  await cmd(`fill ${X - 8} ${Y + 5} ${Z - 8} ${X + 8} ${Y + 5} ${Z + 8} light`); await cmd(`spawnpoint ${NAME} ${X} ${Y + 1} ${Z}`); await cmd(`tp ${NAME} ${X}.5 ${Y + 1} ${Z}.5`); await wait(1500);
  const say = (ok, name, r) => log(`${ok ? 'PASS' : 'FAIL'}: ${name}: ${JSON.stringify(r)}`);
  await cmd(`effect give ${NAME} hunger 6 200`); await cmd(`give ${NAME} rotten_flesh 2`); await wait(7000);
  const e = await runner.run('eat', { food: 'rotten_flesh' }); say(e.ok, 'eat', e);
  await cmd(`effect clear ${NAME}`); await cmd(`tp ${NAME} ${X}.5 ${Y + 1} ${Z}.5 180 0`); await wait(500);
  await cmd(`summon enderman ${X}.5 ${Y + 1} ${Z - 6}.5 {NoAI:1b,Tags:["waittest"]}`); await wait(800);
  const seen = !!bot.nearestEntity((x) => x.name === 'enderman'); await bot.look(0, 0, true);
  const p = bot.entity.position.clone(); const r = await runner.run('wait', { seconds: 25 }); const moved = bot.entity.position.distanceTo(p);
  say(r.ok && moved < 1 && seen && bot.entity.pitch < -0.5, `wait, moved ${moved.toFixed(1)}, enderman there ${seen}, pitch ${bot.entity.pitch.toFixed(2)}`, r);
  await cmd('kill @e[tag=waittest]');
  await cmd(`give ${NAME} cobblestone 192`); await cmd(`give ${NAME} oak_door 1`); await wait(800);
  const design = { kind: 'building', purpose: 'a test shelter', footprint: { shape: 'rect' }, width: 3, depth: 3, floors: 1, wall_height: 2, roof: { type: 'flat', battlements: false, roof_access: false },
    materials: { walls: 'cobblestone', floor: 'cobblestone', foundation: 'cobblestone', roof: 'cobblestone', door: 'oak_door' }, symmetry: 'none', openings: [{ kind: 'door', wall: 'front', position: 'center' }], decoration: [] };
  const b = await runner.run('build', { design, x: X + 2, y: Y, z: Z + 2, facing: 'south' }); say(b.ok, 'build', { ...b, args: undefined });
} catch (e) { log(e.stack); } finally {
  await cmd(`fill ${X - 8} ${Y - 8} ${Z - 8} ${X + 8} ${Y + 6} ${Z + 8} air`); await cmd(`forceload remove ${at}`); await cmd('kill @e[tag=waittest]'); quit(); rcon.close(); setTimeout(() => process.exit(), 600);
}
