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
import { createRequire } from 'node:module';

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
const bodyEvents = [];
const { bot, runner, quit } = await startBody({
  host: config.server.host, port: life.port, name: NAME, version: config.server.minecraft_version,
  emit: (kind, details) => { bodyEvents.push({ kind, details, at: Date.now() }); if (!quiet || ['death', 'kicked', 'disconnected'].includes(kind)) console.log(`  body: ${kind} ${JSON.stringify(details).slice(0, 200)}`); },
});

// A second player for the skills that need one. A plain bot the harness steers; not a character.
const req = createRequire(path.join(ROOT, 'body', 'package.json'));
const mineflayer = req('mineflayer');
const { pathfinder, Movements, goals } = req('mineflayer-pathfinder');
const VISITOR = 'Visitor';
const visitor = mineflayer.createBot({ host: config.server.host, port: life.port, username: VISITOR, auth: 'offline', version: config.server.minecraft_version });
visitor.loadPlugin(pathfinder);
await new Promise((r) => visitor.once('spawn', r));
visitor.pathfinder.setMovements(Object.assign(new Movements(visitor), { canDig: false, allow1by1towers: false, scafoldingBlocks: [] }));
const visitorStop = () => visitor.pathfinder.setGoal(null);
const visitorFollow = () => { const t = visitor.players[NAME]?.entity; if (t) visitor.pathfinder.setGoal(new goals.GoalFollow(t, 2), true); };

// ---------------------------------------------------------------- the yard
const B = { x: 8, y: 150, z: 8 };
const P = (dx, dy, dz) => ({ x: B.x + dx, y: B.y + dy, z: B.z + dz });
const xyz = (p) => `${p.x} ${p.y} ${p.z}`;
const START = P(8, 0, 7);
const ANVIL = P(2, 0, 2);
const SIGN = P(6, 0, 4);
const WALL = P(12, 1, 2);     // a block in the wall; frames hang on its south side
const FRAME = P(12, 1, 3);    // where that frame hangs
const FIELD = P(8, 0, 12);    // where the animals for a try appear
const POST = P(4, 0, 12);     // a fence post to tie them to
const PEN = P(22, 0, 12);     // where 'bring' takes them
const ANIMAL_KINDS = ['sheep', 'cow', 'leash_knot'];
const CHEST = P(2, 0, 9);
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
  await cmd(`setblock ${xyz(P(5, 0, 6))} crafting_table`);
  await cmd(`fill ${xyz(P(10, 0, 2))} ${xyz(P(14, 2, 2))} stone_bricks`);
  await cmd('time set day');
  await cmd('weather clear');
  await cmd(`gamemode survival ${NAME}`);
  await cmd(`effect give ${NAME} resistance infinite 4 true`); // a test bot, so a stray mob does not end the test
  await cmd(`gamemode survival ${VISITOR}`);
  await cmd(`effect give ${VISITOR} resistance infinite 4 true`);
}

async function freshCorner() {
  await cmd(`kill ${sel('item_frame')}`);
  await cmd(`kill ${sel('glow_item_frame')}`);
  await cmd(`kill ${sel('item')}`);
  await cmd(`setblock ${xyz(SIGN)} air`);
  await cmd(`setblock ${xyz(ANVIL)} anvil`); // anvils wear out with use, as in the game
  for (const k of ANIMAL_KINDS) await cmd(`kill ${sel(k)}`);
  await cmd(`kill ${sel('item')}`); // the drops of the animals just removed
  await cmd(`setblock ${xyz(POST)} oak_fence`);
  await cmd(`setblock ${xyz(CHEST)} air`);
  await cmd(`clear ${NAME}`);
  await cmd(`xp set ${NAME} 0 levels`);
  await cmd(`xp set ${NAME} 0 points`);
  await cmd(`tp ${NAME} ${START.x + 0.5} ${START.y} ${START.z + 0.5} 180 0`);
  visitorStop();
  await cmd(`clear ${VISITOR}`);
  await cmd(`tp ${VISITOR} ${START.x + 0.5} ${START.y} ${START.z + 3.5} 0 0`);
  await wait(800);
}

// ---------------------------------------------------------------- what each skill gets
const summon = async (kind, dx = 0) => { await cmd(`summon ${kind} ${FIELD.x + dx + 0.5} ${FIELD.y} ${FIELD.z + 0.5}`); await wait(600); };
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
  name_animal: {
    setup: async (i) => { await cmd(`give ${NAME} name_tag[custom_name="Bessie ${i}"]`); await summon('sheep'); },
    args: (i) => ({ animal: 'sheep', name: `Bessie ${i}` }),
    stopAfterMs: 400,
  },
  leash: {
    setup: async () => { await cmd(`give ${NAME} lead`); await summon('sheep'); },
    args: () => ({ animal: 'sheep' }),
    stopAfterMs: 400,
  },
  tie: {
    setup: async () => { await cmd(`give ${NAME} lead`); await summon('sheep'); await runner.run('leash', { animal: 'sheep' }); },
    args: () => ({ ...POST }),
    stopAfterMs: 400,
  },
  unleash: {
    setup: async () => { await cmd(`give ${NAME} lead`); await summon('sheep'); await runner.run('leash', { animal: 'sheep' }); },
    args: () => ({ animal: 'sheep' }),
    stopAfterMs: 300,
  },
  bring: {
    setup: async () => { await cmd(`give ${NAME} lead`); await summon('sheep'); },
    args: () => ({ animal: 'sheep', ...PEN }),
    stopAfterMs: 2500, // on the way, with the sheep on its lead
  },
  feed: {
    setup: async () => { await cmd(`give ${NAME} wheat 3`); await summon('cow'); },
    args: () => ({ animal: 'cow' }),
    stopAfterMs: 300,
  },
  breed: {
    setup: async () => { await cmd(`give ${NAME} wheat 2`); await summon('cow'); await summon('cow', 2); },
    args: () => ({ animal: 'cow' }),
    stopAfterMs: 1500, // between the first and the second cow
  },
  shear: {
    setup: async () => { await cmd(`give ${NAME} shears`); await summon('sheep'); },
    args: () => ({}),
    stopAfterMs: 300,
  },
  dye_animal: {
    setup: async () => { await cmd(`give ${NAME} red_dye`); await summon('sheep'); },
    args: () => ({ dye: 'red_dye' }),
    stopAfterMs: 300,
  },
  give: {
    setup: async () => { await cmd(`give ${NAME} diamond 2`); await cmd(`tp ${VISITOR} ${FIELD.x + 0.5} ${FIELD.y} ${FIELD.z + 3.5}`); await wait(500); },
    args: () => ({ player: VISITOR, item: 'diamond', count: 1 }),
    stopAfterMs: 300,
  },
  lead: {
    // odd tries: the visitor stops for six seconds on the way, so the leader has to wait and look back
    setup: async (i) => {
      visitorFollow();
      if (i % 2) setTimeout(() => { visitorStop(); setTimeout(visitorFollow, 6000); }, 2500);
    },
    args: () => ({ player: VISITOR, ...PEN }),
    stopAfterMs: 2000,
  },
  dye_wool: {
    skill: 'craft',
    setup: async () => { await cmd(`give ${NAME} white_wool`); await cmd(`give ${NAME} red_dye`); },
    args: () => ({ item: 'red_wool' }),
    stopAfterMs: 300,
  },
  dye_glass: {
    skill: 'craft',
    setup: async () => { await cmd(`give ${NAME} glass 8`); await cmd(`give ${NAME} blue_dye`); },
    args: () => ({ item: 'blue_stained_glass' }),
    stopAfterMs: 1500,
  },
  take_down: {
    setup: async () => { await cmd(`summon item_frame ${xyz(FRAME)} {Facing:3b,Item:{id:"minecraft:diamond",count:1}}`); await wait(500); },
    args: () => ({ ...FRAME }),
    stopAfterMs: 300, // on its way to the frame
  },
};

const inventory = () => { const c = {}; for (const it of bot.inventory.items()) c[it.name] = (c[it.name] ?? 0) + it.count; return c; };
/** What the server says the bot carries: the truth, whatever the bot's own copy of its inventory says. */
const ITEMS_WATCHED = ['iron_pickaxe', 'oak_sign', 'item_frame', 'diamond', 'name_tag', 'lead', 'shears', 'wheat', 'white_wool', 'red_dye', 'red_wool', 'glass', 'blue_dye', 'blue_stained_glass'];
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
  // not lost: a lead on an animal, or food an animal ate (it is in love)
  const onLead = Number((await rcon.command(`execute if entity @e[type=sheep,x=${B.x + 15},y=${B.y},z=${B.z + 15},distance=..40,nbt={leash:{}}]`)).match(/Count: (\d+)/i)?.[1] ?? 0);
  let fed = 0;
  for (let i = 0; i < 4; i++) {
    const r = await rcon.command(`data get entity @e[type=cow,limit=1,sort=nearest,x=${FIELD.x},y=${FIELD.y},z=${FIELD.z},distance=${i ? `${i * 0.5}..` : '..'}] InLove`);
    if (/has the following entity data: [1-9]/.test(r)) fed++;
  }
  if (lost.lead && onLead) { lost.lead -= Math.min(lost.lead, onLead); if (!lost.lead) delete lost.lead; }
  if (lost.wheat && fed) { lost.wheat -= Math.min(lost.wheat, fed); if (!lost.wheat) delete lost.wheat; }
  return { lost, on_lead: onLead, fed, frames: await count('item_frame'), frame_holds: frame, dropped: await count('item'), sign_placed: sign, client_agrees: JSON.stringify(Object.entries(inventory()).sort()) === JSON.stringify(Object.entries(now).sort()) };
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
      const res = await runner.run(t.skill ?? name, t.args(i));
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
    const running = runner.run(t.skill ?? name, t.args(0));
    await moment;
    runner.stop();
    const res = await running;
    const where = await lostItems(before);
    r.interrupted = { reason: res.reason ?? (res.ok ? 'finished before the stop' : null), ...where };
    console.log(`${name} stopped halfway: ${JSON.stringify(r.interrupted)}`);
    report.skills[name] = r;
  }
  if (!only.length || only.includes('lead')) {
    // the one being led walks off and does not come back: the leader must give up, not lead forever
    await freshCorner();
    visitorFollow();
    setTimeout(async () => { visitorStop(); await cmd(`tp ${VISITOR} ${B.x + 15} ${B.y} ${B.z + 30}`); await cmd(`tp ${VISITOR} ${B.x + 300} ${B.y + 20} ${B.z + 300}`); }, 2000);
    const res = await runner.run('lead', { player: VISITOR, ...PEN });
    report.lead_wandered_off = { reason: res.reason ?? 'finished', ms: res.ms };
    console.log(`lead, visitor wanders off: ${res.reason ?? 'finished'} after ${res.ms} ms`);
    await cmd(`tp ${VISITOR} ${START.x + 0.5} ${START.y} ${START.z + 3.5}`);
  }
  if (!only.length || only.includes('loss')) {
    // noticing a loss, with the mind's own memory of possessions fed by what this body sees
    const { Possessions } = await import('../mind/possessions.js');
    const { perceive } = await import('../body/inhabitant/perceive.js');
    const { isHostile } = await import('../body/src/agent/library/mobs.js');
    const look = () => perceive(bot, isHostile, { blocks: false });
    const r = { chest: 0, display: 0, animal: 0, look_in: 0, tries: TRIES, notes: [] };
    for (let i = 0; i < TRIES; i++) {
      await freshCorner();
      let t = 0;
      const mem = new Possessions(() => t);
      const seen = [];
      const onEvent = (e) => { if (e.kind === 'container_seen') { const l = mem.container(e.details); if (l) seen.push(l); } };
      const feed = () => { for (const e of bodyEvents.splice(0)) onEvent(e); };
      bodyEvents.length = 0;
      // a chest with things in it; it looks in, someone takes the diamond, it looks again
      await cmd(`setblock ${xyz(CHEST)} chest{Items:[{Slot:0b,id:"minecraft:diamond",count:2},{Slot:1b,id:"minecraft:bread",count:5}]}`);
      await wait(500);
      const l1 = await runner.run('look_in', { ...CHEST });
      await wait(300); feed();
      await cmd(`item replace block ${xyz(CHEST)} container.0 with air`);
      const l2 = await runner.run('look_in', { ...CHEST });
      await wait(300); feed();
      if (l1.ok && l2.ok) r.look_in++;
      const chestLoss = seen.find((l) => l.what === 'chest' && l.missing.diamond === 2);
      if (chestLoss) r.chest++; else r.notes.push(`chest ${i}: ${JSON.stringify(seen)} ${l1.reason ?? ''} ${l2.reason ?? ''}`);
      // a frame with a diamond; someone takes it out
      await cmd(`summon item_frame ${xyz(FRAME)} {Facing:3b,Item:{id:"minecraft:diamond",count:1}}`);
      await cmd(`summon sheep ${FIELD.x + 0.5} ${FIELD.y} ${FIELD.z + 0.5} {CustomName:"Bessie",NoAI:1b}`);
      await wait(1200);
      mem.perceived(look());
      await cmd(`data remove entity @e[type=item_frame,limit=1,sort=nearest,x=${FRAME.x},y=${FRAME.y},z=${FRAME.z}] Item`);
      await wait(1000);
      const frameLoss = mem.perceived(look()).find((l) => l.what === 'display');
      if (frameLoss?.was === 'diamond') r.display++; else r.notes.push(`display ${i}: ${JSON.stringify(frameLoss)}`);
      // the named sheep is gone; it notices after a minute of not seeing it from its spot
      await cmd(`kill @e[type=sheep,x=${FIELD.x},y=${FIELD.y},z=${FIELD.z},distance=..5]`);
      await wait(800);
      const tp = await cmd(`tp ${NAME} ${FIELD.x + 0.5} ${FIELD.y} ${FIELD.z - 2.5}`);
      await wait(800);
      mem.perceived(look()); t += 61_000;
      const animalLoss = mem.perceived(look()).find((l) => l.what === 'animal');
      if (animalLoss?.called === 'Bessie') r.animal++; else r.notes.push(`animal ${i}: ${JSON.stringify(animalLoss)} ${tp}`);
      console.log(`loss ${i + 1}/${TRIES}: chest ${!!chestLoss}, display ${frameLoss?.was === 'diamond'}, animal ${animalLoss?.called === 'Bessie'}`);
    }
    report.skills.loss = r;
  }
  if (!only.length || only.includes('received')) {
    // noticing a gift: the visitor throws an emerald to it
    const r = { ok: 0, tries: TRIES };
    for (let i = 0; i < TRIES; i++) {
      await freshCorner();
      await cmd(`give ${VISITOR} emerald`);
      for (let k = 0; k < 20 && !visitor.inventory.items().some((x) => x.name === 'emerald'); k++) await wait(150);
      if (!visitor.inventory.items().some((x) => x.name === 'emerald')) console.log('  (the visitor never got its emerald)');
      await cmd(`tp ${VISITOR} ${START.x + 0.5} ${START.y} ${START.z + 2.5} 180 0`); // two blocks off, as a player hands something over (closer, the throw flies past)
      // throw only once the visitor's own client knows where it stands, or it aims from where it was
      for (let k = 0; k < 30 && Math.abs(visitor.entity.position.z - (START.z + 2.5)) > 0.1; k++) await wait(100);
      await wait(300);
      const t0 = Date.now();
      await visitor.lookAt(bot.entity.position.offset(0, 0.2, 0), true);
      await visitor.tossStack(visitor.inventory.items().find((x) => x.name === 'emerald'));
      await wait(4000); // a thrown item cannot be picked up for its first 2 seconds
      // a gift that lands beside it is fetched, as a player would
      if (!bodyEvents.some((e) => e.kind === 'received' && e.at >= t0)) { r.fetched = (r.fetched ?? 0) + 1; await runner.run('pick_up', { item: 'emerald' }); await wait(500); }
      const got = bodyEvents.find((e) => e.kind === 'received' && e.at >= t0);
      if (got?.details?.from === VISITOR && got.details.item === 'emerald') r.ok++;
      console.log(`received ${i + 1}/${TRIES}: ${got ? JSON.stringify(got.details) : `no event (Tester sees the visitor: ${!!bot.players[VISITOR]?.entity}; carries ${JSON.stringify(inventory())}; visitor has ${visitor.inventory.items().map((x) => x.name)}; item on the ground at ${Object.values(bot.entities).find((e) => e.name === 'item')?.position ?? '-'}; Tester at ${bot.entity.position}, visitor at ${visitor.entity.position})`}`);
    }
    report.skills.received = r;
  }
} finally {
  report.finished = new Date().toISOString();
  const dir = path.join(ROOT, 'docs', 'measurements');
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${report.started.slice(0, 10)}-skills.json`);
  writeFileSync(file, JSON.stringify(report, null, 2));
  console.log('\nSummary:');
  for (const [n, r] of Object.entries(report.skills)) console.log(`  ${n}: ${r.ok}/${r.tries.length ?? r.tries}; stopped halfway: ${JSON.stringify(r.interrupted)}`);
  console.log(`Written to ${file}`);
  rcon.close();
  quit();
  visitor.quit();
  setTimeout(() => process.exit(0), 1000);
}
