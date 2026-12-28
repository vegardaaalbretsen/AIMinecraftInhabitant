// Leaving things tidy, in the `dev` world: takes down a high pillar, picks up what lies about, goes home by the door and not
// through the wall, and mends a hole: node tools/tidy-test.js [x] [z] (about 1 min)
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { ROOT } from '../config/load.js';
const from = (f) => import(pathToFileURL(path.join(process.env.SERVER_ROOT ?? ROOT, f)).href);
const { loadConfig, lifeConfig } = await from('config/load.js'); const { rconFor } = await from('server/paper.js');
const [X = '-1700', Z = '1300'] = process.argv.slice(2); const NAME = 'Tidier'; const Vec3 = createRequire(path.join(ROOT, 'body', 'package.json'))('vec3');
const c = loadConfig(); const life = lifeConfig(c, 'dev'); const rcon = await rconFor(c.server, life); const wait = (ms) => new Promise((r) => setTimeout(r, ms));
process.chdir(path.join(ROOT, 'body')); const { startBody } = await import('../body/inhabitant/body.js'); const say = console.log; console.log = () => {};
const { bot, runner, perceive, quit } = await startBody({ host: '127.0.0.1', port: life.port, name: NAME, version: c.server.minecraft_version, emit: () => {} });
const check = (ok, what, more = '') => say(`${ok ? 'PASS' : 'FAIL'} ${what} ${more}`); const cmd = (s) => rcon.command(s); const name = (x, y, z) => bot.blockAt(new Vec3(x, y, z), false)?.name;
try {
  await cmd(`gamemode creative ${NAME}`); await cmd(`spreadplayers ${X} ${Z} 0 8 false ${NAME}`); await wait(3500);
  const o = bot.entity.position.floored(); const Y = o.y + 40; const fill = (a, b, w) => cmd(`fill ${o.x + a[0]} ${Y + a[1]} ${o.z + a[2]} ${o.x + b[0]} ${Y + b[1]} ${o.z + b[2]} ${w}`); const at = (x, y, z) => [o.x + x, Y + y, o.z + z];
  try {
    await fill([-14, -1, -14], [14, -1, 14], 'smooth_stone'); await cmd(`tp ${NAME} ${at(0, 0, 0).join(' ')}`); await cmd(`clear ${NAME}`); await cmd(`give ${NAME} cobblestone 40`); await cmd(`give ${NAME} stone_pickaxe`); await cmd(`gamemode survival ${NAME}`); await wait(2000);
    // a pillar of nine, as the path finder leaves it: told by the game's own event of a block placed
    for (let y = 0; y < 9; y++) { await cmd(`setblock ${at(6, y, 0).join(' ')} cobblestone`); await wait(60); bot.emit('blockPlaced', null, bot.blockAt(new Vec3(...at(6, y, 0)), false)); }
    const l = perceive().leftovers; check(l?.list[0]?.shape === 'a pillar 9 high' && l.list[0].own, 'knows of the pillar it left', JSON.stringify(l?.list[0]));
    const [x, y, z] = at(6, 0, 0); const t = await runner.run('take_down', { x, y, z }); let up = 0; for (let h = 0; h < 12; h++) for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) if (name(x + a, y + h, z + b) === 'cobblestone') up++;
    check(t.ok && !up, 'takes it down, and leaves no other', `${Math.round(t.ms / 1000)} s, ${t.details?.told}, ${up} cobblestone standing, health ${bot.health}`);
    for (const [i, n] of [['coal', 3], ['stick', 2], ['apple', 1]].entries()) await cmd(`summon item ${at(-4 - i * 2, 0, 4).join(' ')} {Item:{id:"minecraft:${n[0]}",count:${n[1]}}}`); await wait(900);
    const p = await runner.run('pick_up', {}); check(p.gained?.coal === 3 && p.gained?.stick === 2 && p.gained?.apple === 1, 'picks up all that lies about', JSON.stringify(p.gained));
    // a hut of its own with a door in the far side
    await fill([-3, 0, -11], [3, 3, -5], 'cobblestone hollow'); await fill([-2, 0, -10], [2, 2, -6], 'air'); await cmd(`setblock ${at(0, 0, -11).join(' ')} oak_door[facing=south,half=lower]`); await cmd(`setblock ${at(0, 1, -11).join(' ')} oak_door[facing=south,half=upper]`); await wait(700);
    const walls = []; for (let a = -3; a <= 3; a++) for (let b = -11; b <= -5; b++) for (let h = 0; h <= 3; h++) { const v = at(a, h, b); if (name(...v) === 'cobblestone') { walls.push(v); bot.inhabitant.leftovers.keep({ x: v[0], y: v[1], z: v[2], block: 'cobblestone' }); } }
    const whole = () => walls.filter((v) => name(...v) !== 'cobblestone').length; await cmd(`tp ${NAME} ${at(0, 0, 8).join(' ')}`); await wait(800); const [hx, hy, hz] = at(0, 0, -8);
    const g = await runner.run('go_to', { x: hx, y: hy, z: hz, distance: 1 }); check(g.ok && !whole(), 'goes in by the door', `${Math.round(g.ms / 1000)} s, ${whole()} wall blocks gone, at ${bot.entity.position.floored()}`); check(perceive().own_building?.indoors, 'knows it is indoors');
    const [bx, by, bz] = at(3, 1, -8); const no = await runner.run('dig', { x: bx, y: by, z: bz }); const cell = await runner.run('shelter', {}); check(!no.ok && !cell.ok && !whole(), 'leaves its own wall alone, and puts up no cell indoors', `${no.missing} | ${cell.missing}`);
    await runner.run('dig', { x: bx, y: by, z: bz, on_purpose: 'yes' }); const told = perceive().own_building; const m = await runner.run('mend', {}); check(told?.gone === 1 && m.ok && !whole(), 'notices the hole and mends it', `${JSON.stringify(told?.some)} ${m.details?.told ?? m.missing}`);
    // walled in with no door at all: only then through the wall
    await fill([0, 0, -11], [0, 1, -11], 'cobblestone'); await wait(500); for (const h of [0, 1]) { const v = at(0, h, -11); bot.inhabitant.leftovers.keep({ x: v[0], y: v[1], z: v[2], block: 'cobblestone' }); }
    const [ox, oy, oz] = at(0, 0, 0); const e = await runner.run('go_to', { x: ox, y: oy, z: oz, distance: 2 }); check(e.ok, 'comes out when it is shut in', `${Math.round(e.ms / 1000)} s ${e.ok ? '' : e.message.slice(-200)}`);
  } finally { await fill([-14, -1, -14], [14, 14, 0], 'air'); await fill([-14, -1, 1], [14, 14, 14], 'air'); }
} catch (e) { say(e.stack); } finally { quit(); rcon.close(); setTimeout(() => process.exit(), 600); }
