// npm run test:skills [-- <skill>...] [--tries N] — tests the expressive skills in the throwaway `skills` world.
//
// It builds a yard in the sky with a corner for each skill, then for each skill: N tries from a fresh corner, and
// one try that is stopped halfway, to check that nothing is lost. Results go to docs/measurements/.
//
// This is a test harness, not the character. It uses admin commands (fill, setblock, summon, give, xp, tp, kill)
// on the `skills` world with a separate bot, Tester. The skills themselves never use a command. It must never be
// pointed at a character's world.
import { loadConfig, lifeConfig, ROOT } from '../config/load.js';
import { rconFor } from '../server/paper.js';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';

const LIFE = 'skills';
const config = loadConfig();
const life = lifeConfig(config, LIFE);
const NAME = life.bot_name;
const argv = process.argv.slice(2);
const TRIES = Number(argv[argv.indexOf('--tries') + 1]) || (argv.includes('--tries') ? 10 : 10);
const only = argv.filter((a, i) => !a.startsWith('--') && argv[i - 1] !== '--tries');

const rcon = await rconFor(config.server, life);
const quiet = process.env.SKILL_TEST_VERBOSE ? false : true;
const cmd = async (c) => {
  const r = (await rcon.command(c)).replace(/§./g, '').trim();
  if (!quiet) console.log(`  rcon> ${c} -> ${r.slice(0, 120)}`);
  if (/Unknown or incomplete|Incorrect argument|Expected|Invalid|not loaded/i.test(r)) throw new Error(`Command failed: ${c}: ${r}`);
  return r;
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

process.chdir(path.join(ROOT, 'body'));
const { startBody } = await import('../body/inhabitant/body.js');
const { bot, runner, quit } = await startBody({
  host: config.server.host, port: life.port, name: NAME, version: config.server.minecraft_version,
  emit: (kind, details) => { if (!quiet || ['death', 'kicked', 'disconnected'].includes(kind)) console.log(`  body: ${kind} ${JSON.stringify(details).slice(0, 200)}`); },
});

// ---------------------------------------------------------------- the yard
const B = { x: 8, y: 150, z: 8 };
const P = (dx, dy, dz) => ({ x: B.x + dx, y: B.y + dy, z: B.z + dz });
const xyz = (p) => `${p.x} ${p.y} ${p.z}`;
const START = P(8, 0, 7);
const ANVIL = P(2, 0, 2);
const SIGN = P(6, 0, 4);
const WALL = P(12, 1, 2);     // a block in the wall; frames hang on its south side
const FRAME = P(12, 1, 3);    // where that frame hangs
const sel = (type) => `@e[type=${type},x=${B.x + 15},y=${B.y},z=${B.z + 15},distance=..40]`;

async function buildYard() {
  await cmd(`forceload add ${B.x - 4} ${B.z - 4} ${B.x + 34} ${B.z + 34}`);
  await cmd(`fill ${xyz(P(-3, -1, -3))} ${xyz(P(33, -1, 33))} grass_block`);
  await cmd(`fill ${xyz(P(-3, 0, -3))} ${xyz(P(33, 6, 33))} air`);
  await cmd(`fill ${xyz(P(-3, 0, -3))} ${xyz(P(33, 1, -3))} glass`); // a rim so nothing walks off the edge
  await cmd(`fill ${xyz(P(-3, 0, 33))} ${xyz(P(33, 1, 33))} glass`);
  await cmd(`fill ${xyz(P(-3, 0, -3))} ${xyz(P(-3, 1, 33))} glass`);
  await cmd(`fill ${xyz(P(33, 0, -3))} ${xyz(P(33, 1, 33))} glass`);
  await cmd(`setblock ${xyz(ANVIL)} anvil`);
  await cmd(`fill ${xyz(P(10, 0, 2))} ${xyz(P(14, 2, 2))} stone_bricks`);
  await cmd('time set day');
  await cmd('weather clear');
  await cmd(`gamemode survival ${NAME}`);
  await cmd(`effect give ${NAME} resistance infinite 4 true`); // a test bot, so a stray mob does not end the test
}

async function freshCorner() {
  await cmd(`kill ${sel('item_frame')}`);
  await cmd(`kill ${sel('glow_item_frame')}`);
  await cmd(`kill ${sel('item')}`);
  await cmd(`setblock ${xyz(SIGN)} air`);
  await cmd(`clear ${NAME}`);
  await cmd(`xp set ${NAME} 0 levels`);
  await cmd(`xp set ${NAME} 0 points`);
  await cmd(`tp ${NAME} ${START.x + 0.5} ${START.y} ${START.z + 0.5} 180 0`);
  await wait(800);
}

// ---------------------------------------------------------------- what each skill gets
const TESTS = {
  rename: {
    setup: async () => { await cmd(`give ${NAME} iron_pickaxe`); await cmd(`xp set ${NAME} 5 levels`); },
    args: (i) => ({ item: 'iron_pickaxe', name: `Old Faithful ${i}` }),
    stopOn: 'windowOpen', // the pickaxe is about to go into the anvil
  },
  write_sign: {
    // even tries place a new sign; odd tries write on one that is already there
    setup: async (i) => { if (i % 2) await cmd(`setblock ${xyz(SIGN)} oak_sign`); else await cmd(`give ${NAME} oak_sign`); },
    args: (i) => ({ ...SIGN, text: `Here lies\ntry ${i}` }),
    stopOn: 'signOpen', // the sign stands, the text is not written yet
  },
  display: {
    setup: async () => { await cmd(`give ${NAME} item_frame`); await cmd(`give ${NAME} diamond`); },
    args: () => ({ item: 'diamond', ...WALL }),
    stopOn: 'entitySpawn', // the frame hangs, the diamond is still in hand
  },
  take_down: {
    setup: async () => { await cmd(`summon item_frame ${xyz(FRAME)} {Facing:3b,Item:{id:"minecraft:diamond",count:1}}`); await wait(500); },
    args: () => ({ ...FRAME }),
    stopAfterMs: 300, // on its way to the frame
  },
};

const inventory = () => { const c = {}; for (const it of bot.inventory.items()) c[it.name] = (c[it.name] ?? 0) + it.count; return c; };
/** What the server says the bot carries: the truth, whatever the bot's own copy of its inventory says. */
const ITEMS_WATCHED = ['iron_pickaxe', 'oak_sign', 'item_frame', 'diamond', 'name_tag', 'lead', 'shears', 'wheat', 'white_wool', 'red_dye', 'red_wool'];
async function serverInventory() {
  const c = {};
  for (const id of new Set([...ITEMS_WATCHED, ...Object.keys(inventory())])) {
    // clear with a count of 0 removes nothing and says how many there are
    const n = Number((await rcon.command(`clear ${NAME} minecraft:${id} 0`)).match(/Found (\d+)/)?.[1] ?? 0);
    if (n) c[id] = n;
  }
  return c;
}
const count = async (type) => Number((await rcon.command(`execute if entity ${sel(type)}`)).match(/Count: (\d+)/i)?.[1] ?? 0);
/** Items it carried before and does not carry now, by the server's count, and what the corner holds instead. */
async function lostItems(before) {
  await wait(1500);
  const now = await serverInventory();
  const lost = {};
  for (const [k, v] of Object.entries(before)) if ((now[k] ?? 0) < v) lost[k] = v - (now[k] ?? 0);
  const frame = (await rcon.command(`data get entity @e[type=item_frame,limit=1,x=${B.x + 15},y=${B.y},z=${B.z + 15},distance=..40] Item.id`)).match(/minecraft:([a-z0-9_]+)/)?.[1] ?? null;
  const sign = (await rcon.command(`data get block ${xyz(SIGN)}`)).includes('front_text');
  return { lost, frames: await count('item_frame'), frame_holds: frame, dropped: await count('item'), sign_placed: sign, client_agrees: JSON.stringify(Object.entries(inventory()).sort()) === JSON.stringify(Object.entries(now).sort()) };
}

// ---------------------------------------------------------------- run
const report = { started: new Date().toISOString(), tries: TRIES, skills: {} };
try {
  await buildYard();
  await freshCorner();
  await runner.run('look_around', {}); // a player arriving in the yard looks at it first
  for (const [name, t] of Object.entries(TESTS)) {
    if (only.length && !only.includes(name)) continue;
    const r = { ok: 0, tries: [], interrupted: null };
    for (let i = 0; i < TRIES; i++) {
      await freshCorner();
      await t.setup(i);
      await wait(400);
      const res = await runner.run(name, t.args(i));
      r.tries.push({ ok: res.ok, reason: res.reason ?? null, missing: res.missing, ms: res.ms, message: res.ok ? undefined : String(res.message ?? '').slice(-200) });
      if (res.ok) r.ok++;
      console.log(`${name} ${i + 1}/${TRIES}: ${res.ok ? 'ok' : `FAILED ${res.reason} ${res.missing ?? ''} ${String(res.message ?? '').slice(-160)}`} (${res.ms} ms)`);
    }
    // stopped halfway
    await freshCorner();
    await t.setup(0);
    await wait(400);
    const before = await serverInventory();
    const moment = t.stopOn ? new Promise((r) => { bot.once(t.stopOn, r); setTimeout(r, 15000); }) : wait(t.stopAfterMs);
    const running = runner.run(name, t.args(0));
    await moment;
    runner.stop();
    const res = await running;
    const where = await lostItems(before);
    r.interrupted = { reason: res.reason ?? (res.ok ? 'finished before the stop' : null), ...where };
    console.log(`${name} stopped halfway: ${JSON.stringify(r.interrupted)}`);
    report.skills[name] = r;
  }
} finally {
  report.finished = new Date().toISOString();
  const dir = path.join(ROOT, 'docs', 'measurements');
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${report.started.slice(0, 10)}-skills.json`);
  writeFileSync(file, JSON.stringify(report, null, 2));
  console.log('\nSummary:');
  for (const [n, r] of Object.entries(report.skills)) console.log(`  ${n}: ${r.ok}/${r.tries.length}; stopped halfway: ${JSON.stringify(r.interrupted)}`);
  console.log(`Written to ${file}`);
  rcon.close();
  quit();
  setTimeout(() => process.exit(0), 1000);
}
