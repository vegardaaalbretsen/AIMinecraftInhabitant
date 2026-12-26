// npm run test:clock — tests the clock in the running `test` world (about 25 minutes).
//   1. Nights are not skipped: while the probe sleeps, game time keeps running at about 20 ticks a second.
//   2. The probe gets up by itself at dawn.
//   3. Phantoms: none while time since rest is under 72000 ticks (3 game days), and they come once it is over.
//
// This is a test harness, not the character. It uses admin commands (fill, setblock, tp, time, tick sprint,
// difficulty) on the throwaway `test` world with a separate bot, ClockProbe. Nothing here is available to a
// character, and it must never be pointed at a character's world.
import { loadConfig, lifeConfig, ROOT } from '../config/load.js';
import { rconFor } from '../server/paper.js';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const NAME = 'ClockProbe';
const LIFE = 'test';
const config = loadConfig();
const life = lifeConfig(config, LIFE);
const rcon = await rconFor(config.server, life);
const cmd = async (c) => { const r = await rcon.command(c); console.log(`  rcon> ${c} -> ${r.replace(/§./g, '').trim().slice(0, 120)}`); if (/not loaded|Unknown or incomplete|Incorrect argument/.test(r)) throw new Error(`Command failed: ${c}: ${r}`); return r; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const report = { started: new Date().toISOString(), steps: [] };
const step = (name, ok, data) => { report.steps.push({ name, ok, ...data }); console.log(`\n${ok ? 'PASS' : 'FAIL'} ${name}: ${JSON.stringify(data)}\n`); };

process.chdir(path.join(ROOT, 'body'));
const { startBody } = await import('../body/inhabitant/body.js');
const Vec3 = createRequire(path.join(ROOT, 'body', 'package.json'))('vec3').Vec3;
const events = [];
let botRef = null;
const { bot, quit } = await startBody({
  host: config.server.host, port: life.port, name: NAME, version: config.server.minecraft_version,
  emit: (kind, details) => { events.push({ at: Date.now(), kind, details, timeOfDay: botRef?.time?.timeOfDay ?? null }); console.log(`  body: ${kind} ${JSON.stringify(details)}`); },
});
botRef = bot;
await new Promise((r) => (bot.time?.time != null ? r() : bot.once('time', r)));

const restoreDifficulty = config.server.properties.difficulty;
const tsr = async () => Number((await cmd(`scoreboard players get ${NAME} tsr`)).match(/has (\d+)/)?.[1] ?? NaN);

try {
  // ---- set up a lit platform in the open sky, with a bed ----
  // Above the probe, where the chunk is already loaded.
  const X = Math.floor(bot.entity.position.x), Y = 200, Z = Math.floor(bot.entity.position.z);
  await cmd('difficulty peaceful');
  await cmd('kill @e[type=phantom]');
  await cmd(`fill ${X - 3} ${Y} ${Z - 3} ${X + 3} ${Y} ${Z + 3} minecraft:stone`);
  await cmd(`fill ${X - 3} ${Y + 1} ${Z - 3} ${X + 3} ${Y + 3} ${Z + 3} minecraft:air`);
  for (const [x1, z1, x2, z2] of [[-3, -3, 3, -3], [-3, 3, 3, 3], [-3, -3, -3, 3], [3, -3, 3, 3]]) await cmd(`fill ${X + x1} ${Y + 1} ${Z + z1} ${X + x2} ${Y + 1} ${Z + z2} minecraft:glass`);
  for (const [dx, dz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) await cmd(`setblock ${X + dx} ${Y + 1} ${Z + dz} minecraft:torch`);
  await cmd(`setblock ${X} ${Y + 1} ${Z} minecraft:white_bed[part=foot,facing=east]`);
  await cmd(`setblock ${X + 1} ${Y + 1} ${Z} minecraft:white_bed[part=head,facing=east]`);
  // Wait until the probe's own copy of the world has the platform, or it falls through it.
  for (let i = 0; i < 40 && bot.blockAt(new Vec3(X, Y + 1, Z))?.name !== 'white_bed'; i++) await wait(250);
  if (bot.blockAt(new Vec3(X, Y + 1, Z))?.name !== 'white_bed') throw new Error('The probe never saw the platform');
  await cmd(`tp ${NAME} ${X - 1 + 0.5} ${Y + 1} ${Z + 1 + 0.5}`);
  await wait(3000);
  if (Math.round(bot.entity.position.y) !== Y + 1) throw new Error(`The probe is at y ${bot.entity.position.y}, not on the platform`);
  await cmd(`scoreboard objectives add tsr minecraft.custom:minecraft.time_since_rest`);
  await wait(3000);

  // ---- 1 and 2: sleep through a whole night ----
  await cmd('time set 12600');
  await wait(2000);
  const bed = bot.blockAt(new Vec3(X, Y + 1, Z)); // the foot of the bed the test placed
  if (bed?.name !== 'white_bed') throw new Error(`No bed at the platform: ${bed?.name}`);
  await bot.sleep(bed);
  const samples = [];
  const sample = () => samples.push({ real_ms: Date.now(), time: bot.time.time, timeOfDay: bot.time.timeOfDay, sleeping: bot.isSleeping });
  sample();
  const sampler = setInterval(sample, 10000);
  const woke = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 15 * 60 * 1000);
    bot.once('wake', () => { clearTimeout(t); resolve({ real_ms: Date.now(), time: bot.time.time, timeOfDay: bot.time.timeOfDay }); });
  });
  clearInterval(sampler);
  sample();
  const first = samples[0];
  const last = samples.at(-1);
  const rate = (last.time - first.time) / ((last.real_ms - first.real_ms) / 1000);
  const maxJump = Math.max(...samples.slice(1).map((s, i) => (s.time - samples[i].time) / ((s.real_ms - samples[i].real_ms) / 1000)));
  step('night is not skipped', rate > 17 && rate < 23 && maxJump < 30, { ticks_per_second: +rate.toFixed(2), largest_rate_between_samples: +maxJump.toFixed(2), slept_from: first.timeOfDay, minutes_asleep: +((last.real_ms - first.real_ms) / 60000).toFixed(1) });
  step('gets up at dawn by itself', !!woke && !bot.isSleeping && (woke.timeOfDay > 22000 || woke.timeOfDay < 1000), { woke_at_time_of_day: woke?.timeOfDay ?? null, still_sleeping: bot.isSleeping });

  // ---- 3a: one night with little time since rest: no phantoms ----
  const tsrLow = await tsr();
  await cmd('time set 14000');
  await cmd(`difficulty ${restoreDifficulty}`);
  const before = events.filter((e) => e.kind === 'phantom_seen').length;
  await wait(4 * 60 * 1000);
  const lowPhantoms = events.filter((e) => e.kind === 'phantom_seen').length - before;
  step('no phantoms when rested', lowPhantoms === 0, { time_since_rest: tsrLow, minutes_watched: 4, phantoms: lowPhantoms });

  // ---- 3b: five game days without sleep: phantoms come ----
  await cmd('difficulty peaceful');
  await cmd('tick sprint 120000');
  const sprintStart = Date.now();
  while ((await tsr()) < tsrLow + 110000 && Date.now() - sprintStart < 15 * 60 * 1000) await wait(10000);
  await cmd('tick sprint stop');
  const tsrHigh = await tsr();
  await cmd('time set 14000');
  await cmd(`difficulty ${restoreDifficulty}`);
  const before2 = events.filter((e) => e.kind === 'phantom_seen').length;
  const watchStart = Date.now();
  while (events.filter((e) => e.kind === 'phantom_seen').length === before2 && Date.now() - watchStart < 8 * 60 * 1000) await wait(5000);
  const highPhantoms = events.filter((e) => e.kind === 'phantom_seen').length - before2;
  step('phantoms come after more than 3 days awake', highPhantoms > 0, { time_since_rest: tsrHigh, game_days_awake: +(tsrHigh / 24000).toFixed(1), minutes_until_first: highPhantoms ? +((events.filter((e) => e.kind === 'phantom_seen')[before2].at - watchStart) / 60000).toFixed(1) : null, phantoms: highPhantoms, sprint_minutes: +((Date.now() - sprintStart) / 60000).toFixed(1) });
} catch (err) {
  step('test ran to the end', false, { error: String(err?.message ?? err) });
} finally {
  // Always exit, even if cleanup below fails: a leftover probe would kick the next run's probe.
  setTimeout(() => process.exit(2), 20000).unref();
  await cmd('tick sprint stop').catch(() => {});
  await cmd('kill @e[type=phantom]').catch(() => {});
  await cmd(`difficulty ${restoreDifficulty}`).catch(() => {});
  try { quit(); } catch { /* already gone */ }
  rcon.close();
  report.finished = new Date().toISOString();
  report.events = events;
  const dir = path.join(ROOT, 'docs', 'measurements');
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${report.started.slice(0, 10)}-clock.json`);
  writeFileSync(file, JSON.stringify(report, null, 2));
  console.log(`Wrote ${file}`);
  const failed = report.steps.filter((s) => !s.ok).length;
  console.log(failed ? `${failed} step(s) failed.` : 'All clock steps passed.');
  setTimeout(() => process.exit(failed ? 1 : 0), 500);
}
