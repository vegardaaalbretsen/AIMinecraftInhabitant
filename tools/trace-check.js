// npm run check:trace [life] — checks over the whole event log that every action traces back to a goal.
// An action is an action_chosen event. Following cause_id from it must reach a goal_set (or a goal_kept that names
// one). Safe-mode actions, which no model chose, must reach safe_mode_entered instead and are counted apart.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig, lifeConfig } from '../config/load.js';
import { EventLog } from '../mind/log.js';

/** @param {EventLog} log */
export function traceActions(log) {
  const rows = log.db.prepare("SELECT id FROM events WHERE kind = 'action_chosen' ORDER BY id").all();
  const goals = new Set(log.db.prepare("SELECT id FROM events WHERE kind = 'goal_set'").all().map((r) => r.id));
  let traced = 0; let safeMode = 0; const untraced = []; const examples = [];
  for (const { id } of rows) {
    const chain = log.causes(id);
    const goal = chain.find((e) => e.kind === 'goal_set' || (/^goal_(kept|resumed)$/.test(e.kind) && goals.has(e.details.goal_id)));
    if (goal) {
      traced++;
      if (examples.length < 3) examples.push(chain.map((e) => `#${e.id} ${e.kind}`).join(' <- '));
    } else if (chain.some((e) => e.kind === 'safe_mode_entered')) safeMode++;
    else untraced.push({ id, chain: chain.map((e) => `#${e.id} ${e.kind}`).join(' <- ') });
  }
  // Every result must hang from the action it reports.
  const orphanResults = log.db.prepare(`SELECT r.id FROM events r LEFT JOIN events c ON c.id = r.cause_id
    WHERE r.kind = 'action_result' AND (c.kind IS NULL OR c.kind <> 'action_chosen')`).all().map((r) => r.id);
  return { actions: rows.length, traced, safeMode, untraced, orphanResults, examples };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const life = lifeConfig(loadConfig(), process.argv[2] || 'dev');
  const log = new EventLog(path.join(life.dataDir, 'life.db'), { lifeId: life.name });
  const r = traceActions(log);
  console.log(`Life "${life.name}": ${r.actions} action(s) in the log.`);
  console.log(`  traced to a goal:            ${r.traced}`);
  console.log(`  traced to safe mode:         ${r.safeMode}`);
  console.log(`  traced to neither:           ${r.untraced.length}`);
  console.log(`  results not hung on an action: ${r.orphanResults.length}`);
  for (const ex of r.examples) console.log(`  example: ${ex}`);
  for (const u of r.untraced.slice(0, 10)) console.log(`  UNTRACED #${u.id}: ${u.chain}`);
  const ok = r.untraced.length === 0 && r.orphanResults.length === 0;
  console.log(ok ? 'PASS: every action traces back to a goal (or to safe mode).' : 'FAIL');
  process.exit(ok ? 0 : 1);
}
