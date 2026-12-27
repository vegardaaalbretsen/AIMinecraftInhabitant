// npm run test:mining -- hidden [--runs N]   — ore hidden beside its tunnel: it must not know of it, nor dig toward it
// npm run test:mining -- find [--minutes N]  — natural terrain: does prospecting find iron and diamonds?
//
// A test harness for the throwaway `mining` world, not the character. It uses admin commands (fill, setblock, give,
// tp, effect, kill) to set a try up; the skills never use one. Never point it at a character's world.
import { loadConfig, lifeConfig, ROOT } from '../config/load.js';
import { rconFor } from '../server/paper.js';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const config = loadConfig();
const life = lifeConfig(config, 'mining');
const NAME = life.bot_name;
const argv = process.argv.slice(2);
const opt = (n, d) => (argv.includes(n) ? Number(argv[argv.indexOf(n) + 1]) : d);
const what = argv[0] ?? 'hidden';
const rcon = await rconFor(config.server, life);
const cmd = async (c) => { const r = (await rcon.command(c)).replace(/§./g, '').trim(); if (/Unknown or incomplete|Incorrect argument|Expected|Invalid|not loaded/i.test(r)) throw new Error(`${c}: ${r}`); return r; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
process.chdir(path.join(ROOT, 'body'));
const { startBody } = await import('../body/inhabitant/body.js');
const Vec3 = createRequire(path.join(ROOT, 'body', 'package.json'))('vec3').Vec3;
const seen = [];
const { bot, runner, quit } = await startBody({ host: config.server.host, port: life.port, name: NAME, version: config.server.minecraft_version,
  emit: (kind, details) => { seen.push({ kind, details, at: Date.now() }); if (/death|damaged|kicked|disconnected|reflex_started/.test(kind)) console.log(`  body: ${kind} ${JSON.stringify(details).slice(0, 220)}`); } });
const dug = []; bot.on('diggingCompleted', (b) => dug.push(b.position.clone()));
const say = (r) => `${r.ok ? 'ok' : `FAILED ${r.reason} ${r.missing ?? ''}`} ${Math.round(r.ms / 1000)} s ${JSON.stringify(r.details ?? {})} ${r.ok ? '' : String(r.message).slice(-200)}`;
const report = { started: new Date().toISOString(), what };
const kit = async () => { await cmd(`clear ${NAME}`); for (const g of ['iron_pickaxe 3', 'iron_sword', 'iron_shovel', 'torch 64', 'cooked_beef 32', 'cobblestone 32', 'shield', 'iron_helmet', 'iron_chestplate', 'iron_leggings', 'iron_boots']) await cmd(`give ${NAME} ${g}`); await wait(800); };

try {
  await cmd(`gamemode survival ${NAME}`);
  if (what === 'hidden') {
    // A block of solid stone in the sky with a small room in it. Ore is scattered through the stone; what the tunnel
    // opens may be seen, the rest may not.
    const runs = opt('--runs', 5);
    const B = { x: 8, y: 180, z: 8 }; const L = 26; const H = 9; const W = 21;
    await cmd(`forceload add ${B.x} ${B.z} ${B.x + L} ${B.z + W}`);
    report.runs = [];
    for (let run = 0; run < runs; run++) {
      await cmd(`effect give ${NAME} resistance 20 4 true`); await cmd(`tp ${NAME} ${B.x + 2.5} ${B.y + H + 3} ${B.z + 10.5}`);
      await cmd(`fill ${B.x} ${B.y} ${B.z} ${B.x + L} ${B.y + H} ${B.z + W} stone`);
      const ores = [];
      for (let i = 0; i < 90; i++) {
        const p = { x: B.x + 4 + Math.floor(Math.random() * (L - 5)), y: B.y + 1 + Math.floor(Math.random() * (H - 2)), z: B.z + 1 + Math.floor(Math.random() * (W - 2)) };
        if (p.z === B.z + 10 && (p.y === B.y + 4 || p.y === B.y + 5)) continue; // not in the tunnel's own way
        const name = ['iron_ore', 'diamond_ore', 'coal_ore'][i % 3];
        await cmd(`setblock ${p.x} ${p.y} ${p.z} ${name}`); ores.push({ ...p, name });
      }
      await cmd(`fill ${B.x + 1} ${B.y + 4} ${B.z + 9} ${B.x + 3} ${B.y + 6} ${B.z + 11} air`);
      await cmd(`setblock ${B.x + 1} ${B.y + 4} ${B.z + 9} torch`);
      await cmd(`tp ${NAME} ${B.x + 2.5} ${B.y + 4} ${B.z + 10.5} -90 0`);
      await kit(); await wait(1500);
      dug.length = 0;
      const nb = (p) => [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map((d) => bot.blockAt(new Vec3(p.x + d[0], p.y + d[1], p.z + d[2]), false));
      const openTo = (p) => nb(p).some((b) => b && b.boundingBox === 'empty');
      const hiddenKnown = () => ores.filter((o) => { const b = bot.blockAt(new Vec3(o.x, o.y, o.z), false); return b?.name === o.name && !openTo(o) && bot.inhabitant.known(b); });
      const clientSees = ores.filter((o) => !openTo(o) && bot.blockAt(new Vec3(o.x, o.y, o.z), false)?.name === o.name).length;
      const room = { ores: ores.length, enclosed_ore_in_the_bots_data: clientSees, known_through_stone: hiddenKnown().length };
      // Ore that shows in the wall of what it dug, that it walked past within 4 blocks: did it notice it?
      const passed = new Map(); const reported = new Set();
      let glanceMs = 0; { const t = performance.now(); for (let i = 0; i < 20; i++) bot.inhabitant.glance(); glanceMs = Math.round((performance.now() - t) / 2) / 10; }
      const watch = setInterval(() => {
        const eye = bot.entity.position.offset(0, 1.62, 0);
        for (const o of ores) if (openTo(o) && eye.distanceTo(new Vec3(o.x + 0.5, o.y + 0.5, o.z + 0.5)) <= 4 && !passed.has(o)) passed.set(o, { client: bot.blockAt(new Vec3(o.x, o.y, o.z), false)?.name, from: String(bot.entity.position.floored().offset(-B.x, -B.y, -B.z)) });
        for (const o of passed.keys()) if (bot.inhabitant.recalls(new Vec3(o.x, o.y, o.z)) === o.name) reported.add(`${o.x},${o.y},${o.z}`);
      }, 200);
      // Asked straight for ore it has not seen: it must say it knows of none.
      const openAtStart = ores.filter(openTo).length;
      const asked = openAtStart ? 'skipped: ore shows in the room' : (await runner.run('collect', { block: 'diamond' })).missing?.[0] ?? 'IT WENT';
      // Dig on along the tunnel until it is through, whatever it sees.
      const calls = [];
      for (let i = 0; i < 12 && bot.entity.position.x < B.x + L - 6; i++) {
        const r = await runner.run('prospect', { way: 'tunnel', direction: 'east', y: B.y + 4, length: 14 });
        calls.push({ ok: r.ok, reason: r.reason, ended: r.details?.ended, found: r.details?.found });
        room.known_through_stone += hiddenKnown().length;
        if (!r.ok || /tunnel is as long|could not/.test(r.details?.ended ?? '')) break;
      }
      await wait(600); clearInterval(watch); // let the last look come in
      const missed = [...passed].filter(([o]) => !reported.has(`${o.x},${o.y},${o.z}`)).map(([o, w]) => `${o.name} ${o.x - B.x},${o.y - B.y},${o.z - B.z} first near from ${w.from}, bot's data ${w.client}, now ${bot.blockAt(new Vec3(o.x, o.y, o.z), false)?.name}, dug ${dug.some((p) => p.x === o.x && p.y === o.y && p.z === o.z)}`);
      // Every block it broke must lie in the tunnel's own row, in a branch (every fourth block, straight sideways), or be ore it could see.
      const astray = dug.filter((p) => !(p.y >= B.y + 3 && p.y <= B.y + 5) /* it goes one stair down first: the roof here is thin */ && !ores.some((o) => o.x === p.x && o.y === p.y && o.z === p.z)).map(String);
      const r = { ...room, asked_for_unseen_ore: asked, glance_ms: glanceMs, ore_passed: passed.size, ore_passed_unnoticed: missed, ore_it_reported: calls.reduce((n, c) => n + Object.values(c.found ?? {}).reduce((m, f) => m + f.count, 0), 0), calls: calls.length, last: calls.at(-1), blocks_dug: dug.length, dug_outside_its_tunnel: astray, reached_x: Math.round(bot.entity.position.x - B.x) };
      report.runs.push(r);
      console.log(`run ${run + 1}/${runs}: ${JSON.stringify(r)}`);
    }
  } else {
    const minutes = opt('--minutes', 25); const until = Date.now() + minutes * 60_000;
    report.trips = []; const total = {};
    await cmd('time set day');
    const X = opt('--x', 400); // far from the stone block of the 'hidden' test, which hangs in the sky near 0 0
    const Z = opt('--z', 0);
    await cmd(`forceload add ${X} ${Z}`); await wait(3000);
    const at = argv.includes('--at') ? argv[argv.indexOf('--at') + 1].split(',') : null; // --at x,y,z: begin exactly there
    await cmd(at ? `tp ${NAME} ${at.join(' ')}` : `spreadplayers ${X} ${Z} 0 60 false ${NAME}`); await wait(4000); await kit();
    const has = (n) => bot.inventory.items().filter((i) => i.name === n).reduce((s, i) => s + i.count, 0);
    let y = 16; // where most iron lies, as the prospect skill tells the Planner
    while (Date.now() < until && !(has('raw_iron') >= 3 && has('diamond') >= 1)) {
      if (has('raw_iron') >= 3) y = -54;
      const placedBefore = has('cobblestone');
      const r = await runner.run('prospect', { y, length: 60, minutes: 6 });
      if (has('cobblestone') < placedBefore) console.log(`  used ${placedBefore - has('cobblestone')} cobblestone`);
      const p = bot.entity.position.floored();
      console.log(`prospect to y ${y}, now at ${p.x} ${p.y} ${p.z}, health ${Math.round(bot.health)}, food ${bot.food}: ${say(r)}`);
      // Everything it knows of, not only what this trip calls new: it may have seen ore before the trip began.
      const known = {};
      for (const q of bot.findBlocks({ matching: (b) => /iron_ore|diamond_ore/.test(b?.name ?? ''), maxDistance: 32, count: 64 })) { const n = bot.blockAt(q, false)?.name; if (n) known[n] = (known[n] ?? 0) + 1; }
      const trip = { y, ok: r.ok, reason: r.reason, seconds: Math.round(r.ms / 1000), ...r.details, at: [p.x, p.y, p.z], health: bot.health, collected: {} };
      for (const name of new Set(Object.keys(known).map((n) => n.replace('deepslate_', '').replace('_ore', '')))) {
        for (let vein = 1; vein <= 6; vein++) { // vein by vein, as long as it knows of one and gets it
          const c = await runner.run('collect', { block: name });
          (trip.collected[name] ??= []).push({ gained: c.gained, reason: c.reason, ...c.details });
          console.log(`  collect ${name}: ${JSON.stringify(c.gained)} ${c.reason ?? ''} mined ${c.details?.mined}, left of the vein ${c.details?.left_of_vein}${c.missing ? ` missing ${c.missing}` : ''}`);
          if (!c.ok) break;
        }
      }
      report.trips.push(trip);
      if (r.reason === 'needs_missing') { await runner.run('eat', {}); await wait(10_000); } // hurt or hungry: rest, as the Planner would
      if (seen.some((e) => e.kind === 'death')) { report.died = seen.filter((e) => e.kind === 'death').map((e) => e.details); break; }
      if (!r.ok) { const f = ['north', 'east', 'south', 'west'][report.trips.length % 4]; await runner.run('prospect', { way: 'tunnel', direction: f, y, length: 60, minutes: 6 }); } // the way down failed: try another direction, to the same depth
      if (/no dry ground/.test(r.details?.ended ?? '')) { const s = report.trips.length % 4; await runner.run('go_to', { x: p.x + [40, 0, -40, 0][s], y: p.y, z: p.z + [0, 40, 0, -40][s], distance: 6 }); await wait(3000); }
    }
    Object.assign(total, { raw_iron: has('raw_iron'), diamond: has('diamond'), coal: has('coal') });
    report.total = total; report.minutes = Math.round((Date.now() - Date.parse(report.started)) / 60_000);
    console.log(`RESULT ${JSON.stringify(total)} in ${report.minutes} min`);
  }
} catch (e) { report.error = String(e.stack ?? e); console.error(e); } finally {
  mkdirSync(path.join(ROOT, 'docs', 'measurements'), { recursive: true });
  writeFileSync(path.join(ROOT, 'docs', 'measurements', `${report.started.slice(0, 10)}-mining-${what}.json`), JSON.stringify(report, null, 2));
  quit(); rcon.close(); setTimeout(() => process.exit(report.error ? 1 : 0), 800);
}
