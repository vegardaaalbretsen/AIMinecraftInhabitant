// npm run status [life] — health, current goal, last events and the model queue, for each life that has data.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { ROOT, loadConfig, lifeConfig } from '../config/load.js';
import { EventLog } from '../mind/log.js';
import { alive, reachable, STATUS_FILE } from '../mind/life.js';

const config = loadConfig();
const dataRoot = path.join(ROOT, 'data');
const names = process.argv[2] ? [process.argv[2]]
  : Object.keys(config.lives).filter((n) => existsSync(path.join(dataRoot, n, 'life.db')));
if (names.length === 0) console.log('No life has started yet. Start one with: npm run life');

const age = (iso) => (iso ? `${Math.round((Date.now() - Date.parse(iso)) / 1000)} s ago` : 'never');
const clock = (t) => (t == null ? '?' : `${String(Math.floor(((t / 1000) + 6) % 24)).padStart(2, '0')}:${String(Math.floor(((t % 1000) / 1000) * 60)).padStart(2, '0')}`);

for (const name of names) {
  const life = lifeConfig(config, name);
  const statusFile = path.join(life.dataDir, STATUS_FILE);
  const s = existsSync(statusFile) ? JSON.parse(readFileSync(statusFile, 'utf8')) : null;
  const running = s && alive(s.supervisor_pid) && s.state !== 'stopped';
  const beatAge = s?.last_heartbeat ? (Date.now() - Date.parse(s.last_heartbeat)) / 1000 : Infinity;
  const serverUp = await reachable(config.server.host, life.port, 1500);
  const healthy = running && s.state === 'connected' && beatAge < 20;

  console.log(`\n=== ${name} (${life.bot_name}) ===`);
  console.log(`Health:     ${healthy ? 'OK' : 'NOT OK'} — supervisor ${running ? `running (pid ${s.supervisor_pid})` : 'not running'}, body ${s?.state ?? 'unknown'}, last heartbeat ${age(s?.last_heartbeat)}, server ${serverUp ? 'up' : 'down'}`);
  if (s) {
    const w = s.where ?? {};
    console.log(`Body:       day ${w.mc_day ?? '?'} ${clock(w.mc_time)} (tick ${w.mc_time ?? '?'}), ${w.dimension ?? '?'} ${w.x ?? '?'} ${w.y ?? '?'} ${w.z ?? '?'}, health ${s.health ?? '?'}, food ${s.food ?? '?'}${s.sleeping ? ', asleep' : ''}`);
    console.log(`Life:       started ${s.started_at}, body started ${s.body_starts} time(s), this body since ${s.body_started_at ?? '-'}`);
  }
  const mindFile = path.join(life.dataDir, 'mind.json');
  if (!life.mind) console.log('Goal:       none (this life has no mind)');
  else if (!existsSync(mindFile)) console.log('Goal:       the mind has not written its state yet');
  else {
    const m = JSON.parse(readFileSync(mindFile, 'utf8'));
    console.log(`Mind:       ${m.mode}${m.safe_since ? ` (SAFE MODE since ${m.safe_since})` : ''}, updated ${m.updated_at}`);
    console.log(`Goal:       ${m.goal?.goal ?? 'none yet'}${m.goal ? `
            because ${m.goal.reason}` : ''}`);
    console.log(`Project:    ${m.project?.project ?? 'none'}${m.project ? ` [${m.project.state}] finished when ${JSON.stringify(m.project.finish)}` : ''}`);
    console.log(`Step:       ${m.step?.text ?? '-'}`);
    console.log(`Action:     ${m.action ? `${m.action.skill} ${JSON.stringify(m.action.args)}` : '-'}; last result: ${m.last_result ? `${m.last_result.skill} ${m.last_result.ok ? 'finished' : m.last_result.reason}` : '-'}`);
  }

  const log = new EventLog(path.join(life.dataDir, 'life.db'), { lifeId: name });
  console.log('Last events:');
  for (const e of log.recent(10)) {
    console.log(`  #${e.id} ${e.real_time} day ${e.mc_day ?? '-'} ${clock(e.mc_time)} ${e.source}/${e.kind} ${JSON.stringify(e.details).slice(0, 120)}`);
  }
  const hour = new Date(Date.now() - 3600_000).toISOString();
  const calls = log.modelCallsSince(hour);
  const byStatus = {};
  for (const c of calls) byStatus[c.status] = (byStatus[c.status] ?? 0) + 1;
  const lastState = log.db.prepare("SELECT kind, real_time FROM events WHERE kind IN ('models_unavailable','models_available') ORDER BY id DESC LIMIT 1").get();
  console.log(`Model queue: ${calls.length} call(s) in the last hour ${JSON.stringify(byStatus)}; models ${lastState?.kind === 'models_unavailable' ? `UNAVAILABLE since ${lastState.real_time}` : 'available'}`);
  log.close();
}
