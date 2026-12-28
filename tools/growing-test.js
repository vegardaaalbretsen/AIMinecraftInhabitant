// Sowing, harvesting and leading animals into a pen with food in the hand, in the `dev` world: node tools/growing-test.js [x] [z]
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { ROOT } from '../config/load.js';
const from = (f) => import(pathToFileURL(path.join(process.env.SERVER_ROOT ?? ROOT, f)).href);
const { loadConfig, lifeConfig } = await from('config/load.js'); const { rconFor } = await from('server/paper.js');
const [x = -1500, z = 1560] = process.argv.slice(2).map(Number); const NAME = 'Grower'; const y = 150;
const c = loadConfig(); const life = lifeConfig(c, 'dev'); const rcon = await rconFor(c.server, life); const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const cmd = (s) => rcon.command(s);
process.chdir(path.join(ROOT, 'body')); const Vec3 = createRequire(path.join(ROOT, 'body', 'package.json'))('vec3'); const { startBody } = await import('../body/inhabitant/body.js'); const say = console.log; console.log = () => {};
const { bot, runner, quit } = await startBody({ host: '127.0.0.1', port: life.port, name: NAME, version: c.server.minecraft_version, emit: () => {} });
const told = (ok, name, r) => say(`${ok ? 'PASS' : 'FAIL'} ${name} ${Math.round((r?.ms ?? 0) / 1000)} s ${JSON.stringify(r?.details ?? {})} ${r?.missing ?? ''} ${r?.ok ? '' : (r?.message ?? '').slice(-300).replace(/\n/g, ' ')}`);
try {
  await cmd(`gamemode creative ${NAME}`); await cmd(`tp ${NAME} ${x} ${y + 3} ${z}`); await wait(3000); for (let i = 0; i < 15 && /not loaded/i.test(await cmd(`fill ${x - 14} ${y - 3} ${z - 14} ${x + 14} ${y - 1} ${z + 14} grass_block`)); i++) { await cmd(`tp ${NAME} ${x} ${y + 3} ${z}`); await wait(700); } await cmd(`fill ${x - 14} ${y} ${z - 14} ${x + 14} ${y + 5} ${z + 14} air`); await cmd(`tp ${NAME} ${x + 0.5} ${y} ${z + 0.5}`); await wait(800); await cmd(`gamemode survival ${NAME}`); await wait(700); if (bot.entity.position.y < y - 1) throw new Error(`it stands at ${bot.entity.position.floored()}: the ground was not there yet; run it again`);
  await cmd('time add 1'); for (let i = 0; i < 9 && !(bot.time.timeOfDay > 500 && bot.time.timeOfDay < 9000); i++) { await cmd('time add 3000'); await wait(1100); }
  await cmd(`clear ${NAME}`); const none = await runner.run('sow', { seed: 'wheat_seeds', x: x + 2, y: y - 1, z: z + 2, width: 4, length: 3 }); told(!none.ok && /a hoe/.test(`${none.missing}`), 'nothing to sow with: said', none);
  for (const i of ['stone_hoe', 'wheat_seeds 11', 'wheat 6', 'white_wool']) await cmd(`give ${NAME} ${i}`); await cmd(`setblock ${x + 4} ${y - 1} ${z + 5} water`); await wait(700);
  const s = await runner.run('sow', { seed: 'wheat_seeds', x: x + 2, y: y - 1, z: z + 2, width: 4, length: 3 }); told(s.ok && s.details?.sown === 11, 'sown', s);
  const early = await runner.run('harvest', {}); told(!early.ok && /furthest grown/.test(`${early.missing}`), 'not ripe yet: said', early);
  await cmd(`fill ${x + 2} ${y} ${z + 2} ${x + 5} ${y} ${z + 4} wheat[age=7] replace wheat`); await wait(600);
  const h = await runner.run('harvest', {}); told(h.ok && h.details?.harvested === 11 && h.details.sown_again >= 9, 'harvested and sown again', h);
  // a garden from a drawing: earth that is tilled, seeds that are sown, a border and a gate
  for (const i of ['oak_fence 30', 'oak_fence_gate 2', 'wheat_seeds 20', 'dirt 8']) await cmd(`give ${NAME} ${i}`); await wait(500);
  const garden = { design: { kind: 'garden', footprint: { shape: 'rect', width: 6, depth: 5 }, border: 'oak_fence', gate: 'oak_fence_gate', soil: 'farmland', plants: ['wheat'] }, x: x - 3, y, z: z + 4, facing: 'north' };
  const g = await runner.run('build', garden); let soil = 0; let crop = 0; for (let i = -16; i < 0; i++) for (let k = -2; k < 14; k++) { if (bot.blockAt(new Vec3(x + i, y - 1, z + k))?.name === 'farmland') soil++; if (bot.blockAt(new Vec3(x + i, y, z + k))?.name === 'wheat') crop++; } told(g.ok && soil >= 10 && crop >= 3, `a garden built from its drawing: ${soil} tilled, ${crop} sown`, g);
  // a pen of 7 by 7 with a gate to the east, and two cows outside it
  await cmd(`fill ${x - 11} ${y} ${z - 11} ${x - 5} ${y} ${z - 5} oak_fence`); await cmd(`fill ${x - 10} ${y} ${z - 10} ${x - 6} ${y} ${z - 6} air`); await cmd(`setblock ${x - 5} ${y} ${z - 8} oak_fence_gate[facing=east]`);
  for (const d of [0, 2]) await cmd(`summon cow ${x + 7 + d} ${y} ${z - 4} {Tags:["growtest"]}`); await wait(1500);
  const l = await runner.run('lure', { animal: 'cow', x: x - 9, y, z: z - 8 }); told(l.ok && l.details?.inside >= 1 && l.details.gate_shut, `${l.details?.inside} of ${l.details?.followed} cows led into the pen, and the gate shut`, l);
  const p = bot.entity.position; say(`     it stands at ${p.floored()}, ${p.x > x - 4.5 ? 'outside' : 'INSIDE'} the pen`);
  await cmd(`give ${NAME} wheat 4`); await wait(500); const b = await runner.run('breed', { animal: 'cow' }); told(b.ok, 'fed over the fence, a young one', b);
} catch (e) { say(e.stack); } finally { await cmd('kill @e[tag=growtest]'); await cmd(`kill @e[type=cow,x=${x},y=${y},z=${z},distance=..30]`); await cmd(`fill ${x - 14} ${y - 3} ${z - 14} ${x + 14} ${y + 5} ${z + 14} air`); await cmd(`kill @e[type=item,x=${x},y=${y},z=${z},distance=..40]`); quit(); rcon.close(); setTimeout(() => process.exit(), 600); }
