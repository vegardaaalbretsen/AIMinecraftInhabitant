// A building with what belongs in it, in the `dev` world: node tools/furnish-test.js [x] [z]
// The bed stands outside on a high platform: the building is not finished before it has been taken up and put inside.
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from '../config/load.js';
const from = (f) => import(pathToFileURL(path.join(process.env.SERVER_ROOT ?? ROOT, f)).href);
const { loadConfig, lifeConfig } = await from('config/load.js'); const { rconFor } = await from('server/paper.js');
const { describeHome } = await import('../mind/own.js'); const { describeSurvey } = await import('../mind/plan.js');
const [X = '-1500', Z = '1480'] = process.argv.slice(2); const NAME = 'Sleeper';
const c = loadConfig(); const life = lifeConfig(c, 'dev'); const rcon = await rconFor(c.server, life); const wait = (ms) => new Promise((r) => setTimeout(r, ms));
process.chdir(path.join(ROOT, 'body')); const { startBody } = await import('../body/inhabitant/body.js'); const say = console.log; console.log = () => {};
const { bot, runner, quit, room, survey, perceive } = await startBody({ host: '127.0.0.1', port: life.port, name: NAME, version: c.server.minecraft_version, emit: (k, d) => { if (/damaged|death/.test(k)) say(`  ${k} ${JSON.stringify(d).slice(0, 120)}`); } });
const told = (ok, name, more = '') => say(`${ok ? 'PASS' : 'FAIL'} ${name} ${more}`);
try {
  await rcon.command(`spreadplayers ${X} ${Z} 0 30 false ${NAME}`); await wait(4000); await rcon.command(`clear ${NAME}`);
  const { x, y, z } = bot.entity.position.floored(); const Y = y + 40;
  const fill = (block, h) => rcon.command(`fill ${x - 8} ${Y - 10} ${z - 10} ${x + 8} ${Y + h} ${z + 10} ${block}`);
  try {
    await fill('dirt', 0); await rcon.command(`tp ${NAME} ${x} ${Y + 1} ${z + 4}`);
    // the bed stands outside, four blocks in front of the building; the design wants it inside
    await rcon.command(`setblock ${x + 1} ${Y + 1} ${z + 8} white_bed[part=head,facing=east]`); await rcon.command(`setblock ${x} ${Y + 1} ${z + 8} white_bed[part=foot,facing=east]`);
    for (const i of ['cobblestone 640', 'oak_door 1', 'dirt 32', 'iron_pickaxe 1', 'chest 1', 'furnace 1', 'crafting_table 1', 'torch 8']) await rcon.command(`give ${NAME} ${i}`);
    await wait(2500); await runner.run('look_around', {}); perceive();
    const design = { kind: 'building', purpose: 'a test', footprint: { shape: 'rect', width: 9, depth: 7 }, floors: 1, wall_height: 3, roof: { shape: 'flat', battlements: false }, roof_access: false,
      materials: { walls: 'cobblestone', floor: 'cobblestone', foundation: 'cobblestone', roof: 'cobblestone', door: 'oak_door' }, symmetry: 'none', openings: [{ type: 'door', wall: 'front', at: 'center' }], decoration: [],
      contents: [{ block: 'white_bed', at: [2, 4], head: 'back' }, { block: 'chest', at: [6, 5] }, { block: 'furnace', at: [7, 5] }, { block: 'crafting_table', at: [7, 4] }, { block: 'torch', at: [4, 5] }] };
    const site = { design, x: x - 4, y: Y, z: z + 3, facing: 'south' }; const words = () => describeSurvey(survey(site), (k) => ({ carried: perceive().inventory[k] ?? 0, stored: 0 }), [{ block: 'its bed', x, y: Y + 1, z: z + 8 }]);
    say(words()); const b = await runner.run('build', site); const s = survey(site);
    told(!b.ok && !s.built && s.contents.filter((c2) => !c2.stands).map((c2) => c2.block).join() === 'white_bed', `everything but the bed, ${Math.round(b.ms / 1000)} s`, `${b.reason} ${b.message?.slice(-160)}`); say(words());
    const d = await runner.run('dig', { x, y: Y + 1, z: z + 8 }); await wait(500); const pick = bot.inventory.items().some((i) => i.name === 'white_bed') ? { ok: true } : await runner.run('pick_up', { item: 'white_bed' });
    told(d.ok && pick.ok && bot.inventory.items().some((i) => i.name === 'white_bed'), 'takes its bed up', `${d.reason ?? ''} ${pick.reason ?? ''}`);
    const again = await runner.run('build', site); told(again.ok && survey(site).built && !again.details.repaired && !again.details.wrong, `the bed stands inside, ${Math.round(again.ms / 1000)} s`, `${again.reason ?? ''} ${JSON.stringify(again.details).slice(0, 300)}`); say(words());
    const bed = survey(site).contents.find((c2) => c2.block === 'white_bed'); const after = room(bed); told(after.closed && after.door && after.inside.length === 3 && !after.outside.length, 'seen as a closed room with its things in it', describeHome({ ...after, ...bed }));
  } finally { await fill('air', 7); await rcon.command(`kill @e[type=item,x=${x},y=${Y},z=${z},distance=..20]`); }
} catch (e) { say(e.stack); } finally { quit(); rcon.close(); setTimeout(() => process.exit(), 600); }
