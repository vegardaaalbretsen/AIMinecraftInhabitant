// npm run why -- <life> x y z — why is this block here? Finds the last time the character placed a block at that
// spot and follows the log back: the part of the design, the action, the step, the project and the goal.
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { loadConfig, lifeConfig } from '../config/load.js';

/** @returns {null | {block:any, chain:any[]}} */
export function why(db, x, y, z) {
  const placed = db.prepare(`SELECT * FROM events WHERE kind = 'block_placed' AND json_extract(details, '$.x') = ? AND json_extract(details, '$.y') = ? AND json_extract(details, '$.z') = ? ORDER BY id DESC LIMIT 1`).get(x, y, z);
  if (!placed) return null;
  const chain = [];
  let id = placed.cause_id;
  const get = db.prepare('SELECT * FROM events WHERE id = ?');
  for (let i = 0; i < 12 && id != null; i++) { const e = get.get(id); if (!e) break; chain.push(e); id = e.cause_id; }
  return { block: placed, chain };
}

if (process.argv[1] && path.basename(process.argv[1]) === 'why.js') {
  const [lifeName, ...xyz] = process.argv.slice(2);
  const [x, y, z] = xyz.map(Number);
  if (!lifeName || [x, y, z].some((n) => !Number.isFinite(n))) { console.log('Usage: npm run why -- <life> x y z'); process.exit(2); }
  const life = lifeConfig(loadConfig(), lifeName);
  const db = new DatabaseSync(path.join(life.dataDir, 'life.db'), { readOnly: true });
  const w = why(db, x, y, z);
  if (!w) { console.log(`Nothing in the log of "${lifeName}" says it placed a block at ${x} ${y} ${z}.`); process.exit(1); }
  const d = JSON.parse(w.block.details);
  console.log(`${d.block} at ${x} ${y} ${z}, placed ${w.block.real_time} (event #${w.block.id})`);
  console.log(`  part:    ${d.part}`);
  for (const e of w.chain) {
    const c = JSON.parse(e.details ?? '{}');
    if (e.kind === 'action_chosen') console.log(`  action:  #${e.id} ${c.skill}${c.why ? ` — ${c.why}` : ''}`);
    else if (e.kind === 'step_set') console.log(`  step:    #${e.id} ${c.step}`);
    else if (e.kind === 'project_set') console.log(`  project: #${e.id} ${c.project}`);
    else if (e.kind === 'goal_set' || e.kind === 'goal_kept') console.log(`  goal:    #${e.id} ${c.goal}${c.reason ? ` — because ${c.reason}` : ''}`);
    else if (e.kind === 'director_woke') console.log(`  asked:   #${e.id} ${c.why ?? ''}`);
  }
}
