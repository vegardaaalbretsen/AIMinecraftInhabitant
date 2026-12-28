// Makes a messy plot ready to build on and begins a building on it with one load, in the `dev` world: node tools/site-test.js [x] [z]
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { ROOT } from '../config/load.js';
const from = (f) => import(pathToFileURL(path.join(process.env.SERVER_ROOT ?? ROOT, f)).href);
const { loadConfig, lifeConfig } = await from('config/load.js'); const { rconFor } = await from('server/paper.js');
const [x = -1700, z = 1560] = process.argv.slice(2).map(Number); const NAME = 'Clearer'; const y = 150;
const c = loadConfig(); const life = lifeConfig(c, 'dev'); const rcon = await rconFor(c.server, life); const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const cmd = (s) => rcon.command(s);
process.chdir(path.join(ROOT, 'body')); const Vec3 = createRequire(path.join(ROOT, 'body', 'package.json'))('vec3'); const { startBody } = await import('../body/inhabitant/body.js');
const { siteWork, plotFor } = await import('../body/inhabitant/build/site.js'); const { survey } = await import('../body/inhabitant/build/builder.js');
const { bot, runner, quit } = await startBody({ host: '127.0.0.1', port: life.port, name: NAME, version: c.server.minecraft_version, emit: () => {} });
const told = (ok, name, r) => console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${Math.round((r?.ms ?? 0) / 1000)} s ${JSON.stringify(r?.details ?? {})} ${r?.missing ?? ''} ${r?.ok ? '' : (r?.message ?? '').slice(-300)}`);
const box = (b) => `${x - 16} ${b} ${z - 16} ${x + 16}`;
try {
  await cmd(`gamemode creative ${NAME}`); await cmd(`tp ${NAME} ${x} ${y + 3} ${z}`); await wait(3000);
  for (let i = 0; i < 15 && /not loaded/i.test(await cmd(`fill ${box(y - 7)} ${y - 1} ${z + 16} dirt`)); i++) await wait(1000);
  await cmd(`fill ${box(y)} ${y + 12} ${z + 16} air`); await cmd(`fill ${box(y - 1)} ${y - 1} ${z + 16} grass_block`);
  await cmd('time add 1'); for (let i = 0; i < 9 && !(bot.time.timeOfDay > 500 && bot.time.timeOfDay < 7000); i++) { await cmd('time add 3000'); await wait(1100); }
  // the mess: pillars, a plug in the air, a tree, a mound, a hollow, a shaft, somebody's chest
  await cmd(`fill ${x + 3} ${y} ${z + 3} ${x + 3} ${y + 4} ${z + 3} cobblestone`); await cmd(`fill ${x + 8} ${y} ${z + 5} ${x + 8} ${y + 2} ${z + 5} dirt`); await cmd(`setblock ${x + 5} ${y + 2} ${z + 8} cobblestone`);
  await cmd(`fill ${x + 5} ${y + 3} ${z + 4} ${x + 7} ${y + 5} ${z + 6} oak_leaves`); await cmd(`fill ${x + 6} ${y} ${z + 5} ${x + 6} ${y + 4} ${z + 5} oak_log`); await cmd(`fill ${x + 9} ${y} ${z + 9} ${x + 11} ${y} ${z + 11} dirt`);
  await cmd(`fill ${x + 2} ${y - 2} ${z + 8} ${x + 3} ${y - 1} ${z + 9} air`); await cmd(`fill ${x + 10} ${y - 7} ${z + 3} ${x + 10} ${y - 1} ${z + 3} air`); await cmd(`setblock ${x + 11} ${y} ${z + 6} chest`);
  await cmd(`clear ${NAME}`); await cmd(`tp ${NAME} ${x} ${y} ${z}`); await cmd(`gamemode survival ${NAME}`);
  for (const i of ['stone_shovel', 'stone_axe', 'stone_pickaxe', 'cooked_beef 8']) await cmd(`give ${NAME} ${i}`); await wait(1500);
  const design = { kind: 'building', purpose: 'a test', footprint: { shape: 'rect', width: 7, depth: 7 }, floors: 1, wall_height: 3, roof: { shape: 'flat', battlements: false }, roof_access: false, materials: { walls: 'cobblestone', floor: 'cobblestone', foundation: 'cobblestone', roof: 'cobblestone', door: 'oak_door' }, symmetry: 'none', openings: [{ type: 'door', wall: 'front', at: 'center' }], decoration: [], contents: [] };
  const site = { design, x: x + 3, y: y - 1, z: z + 9, facing: 'south' }; const plot = plotFor(bot, site); const w = siteWork(bot, plot);
  console.log('plot', JSON.stringify(plot), 'to do', w.above.length, 'above', w.holes.length, 'holes', JSON.stringify(w.kept));
  const r = await runner.run('clear_site', site); const left = siteWork(bot, plot); told(r.ok && !left.above.length && !left.holes.length, 'the plot is bare and level', r);
  told(bot.blockAt(new Vec3(x + 11, y, z + 6))?.name === 'chest', 'the chest still stands', null);
  await cmd(`give ${NAME} cobblestone 80`); await wait(800); const b = await runner.run('build', site); const s = survey(bot, site);
  const { planFor } = await import('../body/inhabitant/build/builder.js'); const { matches } = await import('../body/inhabitant/build/place.js'); const all = planFor(bot, site).blocks.filter((q) => !q.auto); const ok = (q) => matches(bot.blockAt(new Vec3(q.x, q.y, q.z)), q);
  const last = Math.max(...all.map((q, i) => (ok(q) ? i : -1))); const gaps = all.slice(0, last).filter((q) => !ok(q) && !/door|glass/.test(q.block)); // left out, with later ones standing
  told(!gaps.length, `no gaps: ${gaps.map((q) => `${q.group} ${q.x - x},${q.y - y},${q.z - z} is ${bot.blockAt(new Vec3(q.x, q.y, q.z))?.name}`).join('; ')}`, null); console.log('    failed:', JSON.stringify(b.details?.failed ?? b.details).slice(0, 500));
  told(s.right >= 60, `with one load of 80, ${s.right} of ${s.total} blocks stand`, null); console.log('   ', String(b.message ?? '').slice(-160));
} catch (e) { console.log(e.stack); } finally { await cmd(`fill ${box(y - 7)} ${y + 12} ${z + 16} air`).catch(() => {}); await cmd('kill @e[type=item]'); await quit(); rcon.close?.(); process.exit(0); }
