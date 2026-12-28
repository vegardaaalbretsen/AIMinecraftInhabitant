// Shot at in its own house, in the `dev` world: a hut with a hole in the wall and a doorway without a door, a pillager outside. The
// reflexes close the house and put up no cell of earth on its floor: node tools/house-test.js [x] [z] (about 1 min)
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { ROOT } from '../config/load.js';
const from = (f) => import(pathToFileURL(path.join(process.env.SERVER_ROOT ?? ROOT, f)).href);
const { loadConfig, lifeConfig } = await from('config/load.js'); const { rconFor } = await from('server/paper.js');
const [X = '-1900', Z = '1100'] = process.argv.slice(2); const NAME = 'Homebody'; const Vec3 = createRequire(path.join(ROOT, 'body', 'package.json'))('vec3');
const c = loadConfig(); const life = lifeConfig(c, 'dev'); const rcon = await rconFor(c.server, life); const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const cmd = (s) => rcon.command(s);
process.chdir(path.join(ROOT, 'body')); const { startBody } = await import('../body/inhabitant/body.js'); const skills = await import('../body/src/agent/library/skills.js'); const say = console.log; console.log = () => {};
const events = []; const { bot, runner, quit } = await startBody({ host: '127.0.0.1', port: life.port, name: NAME, version: c.server.minecraft_version, emit: (e, d) => events.push([e?.kind ?? e, d ?? e?.details]) });
const check = (ok, what, more = '') => say(`${ok ? 'PASS' : 'FAIL'} ${what} ${more}`); const name = (x, y, z) => bot.blockAt(new Vec3(x, y, z), false)?.name;
try {
  await cmd(`gamemode creative ${NAME}`); await cmd(`spreadplayers ${X} ${Z} 0 8 false ${NAME}`); await wait(3500); const o = bot.entity.position.floored(); const Y = o.y + 40;
  const at = (x, y, z) => [o.x + x, Y + y, o.z + z]; const fill = (a, b, w) => cmd(`fill ${at(...a).join(' ')} ${at(...b).join(' ')} ${w}`);
  const inside = () => { const out = []; for (let a = -4; a <= 4; a++) for (let b = -3; b <= 3; b++) for (let h = 0; h <= 2; h++) { const n = name(...at(a, h, b)); if (n && !/air/.test(n)) out.push(`${n} ${a} ${h} ${b}`); } return out; };
  const hut = async () => {
    await cmd(`kill @e[type=pillager]`); await fill([-14, 0, -14], [14, 6, 14], 'air'); await fill([-14, -1, -14], [14, -1, 14], 'smooth_stone'); await fill([-5, 0, -4], [5, 3, 4], 'cobblestone hollow'); await fill([-4, 0, -3], [4, 0, 3], 'air'); await wait(500);
    for (let a = -5; a <= 5; a++) for (let b = -4; b <= 4; b++) for (let h = 0; h <= 3; h++) { const v = at(a, h, b); if (name(...v) === 'cobblestone' && !(a === 0 && b === 4 && h < 2)) bot.inhabitant.leftovers.keep({ x: v[0], y: v[1], z: v[2], block: 'cobblestone' }); }
    await fill([0, 0, 4], [0, 1, 4], 'air'); await cmd(`setblock ${at(-5, 1, 0).join(' ')} air`); await cmd(`clear ${NAME}`); for (const i of ['dirt 40', 'cobblestone 8', 'oak_door 1']) await cmd(`give ${NAME} ${i}`);
    await cmd(`gamemode survival ${NAME}`); await cmd(`effect give ${NAME} instant_health 1 5`); await cmd(`tp ${NAME} ${at(2, 0, 0).join(' ')}`); await wait(900);
  };
  try {
    await hut(); check(bot.inhabitant.house.indoors() && !bot.inhabitant.house.shut(), 'knows it is at home, and that the house stands open');
    const state = () => { const l = bot.inhabitant.house.look(); const p = bot.entity.position.floored().minus(new Vec3(...at(0, 0, 0))); return JSON.stringify({ indoors: bot.inhabitant.house.indoors(), open: l.open, doors: l.doors.length, ways: l.ways.map((v) => [v.x - o.x, v.y - Y, v.z - o.z]), cells: l.cells.size, hostile: l.hostile, at: [p.x, p.y, p.z], hp: Math.round(bot.health), blocks: bot.inventory.items().map((i) => `${i.name} ${i.count}`).join() }); };
    let t = Date.now(); const r = await skills.digIn(bot); say(state()); check(r && /_door$/.test(name(...at(0, 0, 4))) && name(...at(-5, 1, 0)) === 'cobblestone', 'the reflex sets the door and stops the hole', `${Date.now() - t} ms, doorway ${name(...at(0, 0, 4))}, hole ${name(...at(-5, 1, 0))}`); check(!inside().length, 'and leaves the floor free', inside().join('; '));
    await hut(); await cmd(`summon pillager ${at(0, 0, 10).join(' ')} {PersistenceRequired:1b,equipment:{mainhand:{id:"crossbow",count:1}}}`); await wait(300); say(`before: ${state()}`); const seen = events.length; await cmd(`damage ${NAME} 12`); t = Date.now(); const low = []; const w = runner.run('wait', { seconds: 25 }).catch(() => {});
    while (Date.now() - t < 24_000 && !(bot.inhabitant.house.shut() && Date.now() - t > 8000)) { low.push(bot.health); if (low.length < 8 || low.length % 8 === 1) say(state()); await wait(400); }
    say(events.slice(seen).filter(([k]) => /reflex|damag/.test(k)).slice(0, 8).map((e) => JSON.stringify(e).slice(0, 200)).join('\n'));
    check(bot.inhabitant.house.shut() && bot.health > 0, 'shot at by a pillager, it closes the house', `after ${Math.round((Date.now() - t) / 1000)} s, health ${Math.round(Math.min(...low))} at the lowest, doorway ${name(...at(0, 0, 4))}, hole ${name(...at(-5, 1, 0))}, at ${bot.entity.position.floored().minus(new Vec3(...at(0, 0, 0)))}`); check(!inside().length, 'and there is no cell of earth in it', inside().join('; ')); runner.stop?.(); await Promise.race([w, wait(500)]);
  } finally { await cmd('kill @e[type=pillager]'); await fill([-14, -1, -14], [14, 6, 14], 'air'); }
} catch (e) { say(e.stack); } finally { quit(); rcon.close(); setTimeout(() => process.exit(), 600); }
