// npm run deaths [life] — deaths per real day, with the cause of each, from the event log.
// This is the number phase 02c has to beat. Time counts only while the body was in the game.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig, lifeConfig } from '../config/load.js';
import { EventLog } from '../mind/log.js';

/** @param {EventLog} log */
export function deathReport(log) {
  const ev = log.db.prepare("SELECT id, real_time, kind, details FROM events WHERE kind IN ('spawned','disconnected','kicked','body_exited','life_stopped','death') ORDER BY id").all()
    .map((e) => ({ ...e, t: Date.parse(e.real_time), details: JSON.parse(e.details) }));
  let inGameMs = 0; let since = null;
  const deaths = [];
  for (const e of ev) {
    if (e.kind === 'spawned') since ??= e.t;
    else if (e.kind === 'death') {
      // The body reports a death twice: the 'death' event and the chat line naming the cause. Count one.
      const prev = deaths.at(-1);
      if (prev && e.t - prev.t < 5000) { if (e.details.message) prev.cause = e.details.message; continue; }
      deaths.push({ id: e.id, at: e.real_time, t: e.t, cause: e.details.message ?? 'unknown' });
    } else if (since != null) { inGameMs += e.t - since; since = null; }
  }
  if (since != null) inGameMs += Date.now() - since;
  const days = inGameMs / 86_400_000;
  return { deaths: deaths.map(({ t, ...d }) => d), in_game_hours: +(inGameMs / 3600_000).toFixed(2), per_real_day: days > 0 ? +(deaths.length / days).toFixed(2) : null };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const life = lifeConfig(loadConfig(), process.argv[2] || 'dev');
  const r = deathReport(new EventLog(path.join(life.dataDir, 'life.db'), { lifeId: life.name }));
  console.log(`Life "${life.name}": ${r.deaths.length} death(s) in ${r.in_game_hours} hours in the game = ${r.per_real_day ?? '?'} per real day.`);
  for (const d of r.deaths) console.log(`  #${d.id} ${d.at}  ${d.cause}`);
}
