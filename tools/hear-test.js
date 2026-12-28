// Hearing, speaking and following in the `dev` world, with two test players far from everybody: node tools/hear-test.js [x] [z] (about 1 min)
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { ROOT } from '../config/load.js';
const from = (f) => import(pathToFileURL(path.join(process.env.SERVER_ROOT ?? ROOT, f)).href);
const { loadConfig, lifeConfig } = await from('config/load.js'); const { rconFor } = await from('server/paper.js');
const [X = '-1500', Z = '1480'] = process.argv.slice(2);
const c = loadConfig(); const life = lifeConfig(c, 'dev'); const rcon = await rconFor(c.server, life); const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const mineflayer = createRequire(path.join(ROOT, 'body', 'package.json'))('mineflayer');
process.chdir(path.join(ROOT, 'body')); const { startBody } = await import('../body/inhabitant/body.js'); const say = console.log; console.log = () => {};
const events = []; const lines = [];
const { bot, runner, say: speak, quit } = await startBody({ host: '127.0.0.1', port: life.port, name: 'Listener', version: c.server.minecraft_version, emit: (k, d) => events.push({ k, d }) });
const other = mineflayer.createBot({ host: '127.0.0.1', port: life.port, username: 'Speaker', version: c.server.minecraft_version, auth: 'offline' });
other.on('message', (m) => lines.push(m.toString()));
const check = (ok, what, more = '') => say(`${ok ? 'PASS' : 'FAIL'} ${what} ${more}`); const heard = (t) => events.find((e) => e.k === 'heard' && e.d.text === t)?.d;
try {
  await new Promise((r) => other.once('spawn', r)); for (const n of ['Listener', 'Speaker']) await rcon.command(`gamemode creative ${n}`);
  await rcon.command(`spreadplayers ${X} ${Z} 0 8 false Listener`); await wait(3500); const at = bot.entity.position.floored(); const Y = at.y + 40; const box = (b) => rcon.command(`fill ${at.x - 6} ${Y - 1} ${at.z - 6} ${at.x + 34} ${Y + 3} ${at.z + 6} ${b}`);
  try {
    await rcon.command(`fill ${at.x - 6} ${Y - 1} ${at.z - 6} ${at.x + 34} ${Y - 1} ${at.z + 6} glass`); await rcon.command(`setblock ${at.x} ${Y} ${at.z - 4} furnace`);
    for (const n of ['Listener', 'Speaker']) await rcon.command(`gamemode survival ${n}`);
    await rcon.command(`tp Listener ${at.x} ${Y} ${at.z}`); await rcon.command(`tp Speaker ${at.x + 3} ${Y} ${at.z}`); await wait(3000);
    check(events.some((e) => e.k === 'person_near' && e.d.name === 'Speaker'), 'notices somebody come near');
    await other.lookAt(bot.entity.position.offset(0.01, 0.4, -4), true); await wait(500); other.chat('hello there'); await wait(800);
    const h = heard('hello there'); check(h && !h.private && h.from === 'Speaker', 'hears chat close by', JSON.stringify(h)); check(h?.looking_at?.block === 'furnace', 'sees which block the speaker looks at');
    speak({ text: '/kill Speaker' }); speak({ text: 'only for you', to: 'Speaker' }); speak({ text: 'for all' }); await wait(1000);
    check(lines.some((l) => /Listener.*kill Speaker/.test(l)) && other.health === 20, 'a command it is made to say is only words'); check(lines.some((l) => /whispers.*only for you/.test(l)), 'speaks to one player alone'); check(lines.some((l) => /Listener.*for all/.test(l)), 'speaks aloud');
    check(!events.some((e) => e.k === 'heard' && e.d.from === 'Listener'), 'does not hear itself');
    // a wall between them: the name shows over it, unless they sneak
    const { seenPlayer } = await import('../body/inhabitant/social.js'); await rcon.command(`fill ${at.x + 1} ${Y} ${at.z - 6} ${at.x + 1} ${Y + 5} ${at.z + 6} stone`); await wait(700);
    check(!!seenPlayer(bot, 'Speaker'), 'knows who stands behind a wall close by'); const seen = (await import('../body/inhabitant/perceive.js')).perceive(bot, () => false, { blocks: false }).entities.find((e) => e.name === 'Speaker'); check(seen?.behind === true, 'and that something is between', JSON.stringify(seen));
    other.setControlState('sneak', true); await wait(900); check(!seenPlayer(bot, 'Speaker'), 'does not notice them there while they sneak'); other.setControlState('sneak', false); await rcon.command(`fill ${at.x + 1} ${Y} ${at.z - 6} ${at.x + 1} ${Y + 5} ${at.z + 6} air`); await wait(500);
    await rcon.command(`tp Speaker ${at.x + 28} ${Y} ${at.z}`); await wait(1500); const f = await runner.run('follow', { player: 'Speaker', seconds: 3 }); check(f.ok, 'comes to somebody 28 blocks away', `${Math.round(f.ms / 1000)} s ${f.reason ?? ''} ${f.missing ?? ''} ${f.message.slice(-120)}`);
    await rcon.command(`tp Listener ${at.x} ${Y} ${at.z}`); await rcon.command(`tp Speaker ${at.x + 400} ${Y} ${at.z}`); await wait(1500);
    other.chat('too far to hear'); other.chat('/tell Listener a letter'); await wait(1000); check(!heard('too far to hear'), 'does not hear chat from afar'); check(heard('a letter')?.private, 'hears a private message from afar', JSON.stringify(heard('a letter')));
    for (let i = 0; i < 30 && !events.some((e) => e.k === 'person_left'); i++) await wait(1000); check(events.some((e) => e.k === 'person_left'), 'notices that they have left');
  } finally { await rcon.command(`setblock ${at.x} ${Y} ${at.z - 4} air`); await box('air'); }
} catch (e) { say(e.stack); } finally { other.quit(); quit(); rcon.close(); setTimeout(() => process.exit(), 600); }
