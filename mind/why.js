// Why a block is there: from the last time it placed one at that spot, back through the log to the goal.
const get = (db, id) => db.prepare('SELECT * FROM events WHERE id = ?').get(id);

/** @returns {null | {block:any, chain:any[]}} */
export function why(db, x, y, z) {
  const placed = db.prepare(`SELECT * FROM events WHERE kind = 'block_placed' AND json_extract(details, '$.x') = ? AND json_extract(details, '$.y') = ? AND json_extract(details, '$.z') = ? ORDER BY id DESC LIMIT 1`).get(x, y, z)
    ?? db.prepare(`SELECT * FROM events WHERE kind = 'action_result' AND json_extract(details, '$.ok') = 1 AND json_extract(details, '$.skill') = 'place' AND json_extract(details, '$.args.x') = ? AND json_extract(details, '$.args.y') = ? AND json_extract(details, '$.args.z') = ? ORDER BY id DESC LIMIT 1`).get(x, y, z);
  if (!placed) return null;
  const chain = [];
  let id = placed.cause_id;
  for (let i = 0; i < 12 && id != null; i++) { const e = get(db, id); if (!e) break; chain.push(e); id = e.cause_id; }
  return { block: placed, chain };
}

/** The same in words for the Talker, with the ids of the events it rests on, or null. */
export function whyWords(db, at) {
  const w = why(db, at.x, at.y, at.z); if (!w) return null;
  const said = []; const ids = [w.block.id];
  for (const e of w.chain) {
    const d = JSON.parse(e.details ?? '{}');
    const line = e.kind === 'action_chosen' && d.why ? `it did so because: ${d.why}` : e.kind === 'project_set' ? `as part of: ${d.project}` : /^goal_(set|kept|resumed)$/.test(e.kind) ? `for the goal: ${d.goal ?? ''}${d.reason ? `, because ${d.reason}` : ''}` : null;
    if (line) { said.push(line); ids.push(e.id); }
  }
  return { text: `placed on day ${w.block.mc_day}; ${said.join('; ')}`, ids };
}

/** One block for each piece of work it has put near a spot, newest first: what there is to tell about a place. */
export function workNear(db, at, reach = 8, n = 3) {
  const rows = db.prepare(`SELECT max(id) id, details, cause_id FROM events WHERE kind = 'block_placed' AND abs(json_extract(details, '$.x') - ?) <= ? AND abs(json_extract(details, '$.y') - ?) <= ? AND abs(json_extract(details, '$.z') - ?) <= ? GROUP BY cause_id ORDER BY id DESC LIMIT ?`).all(at.x, reach, at.y, reach, at.z, reach, n);
  return rows.map((r) => { const d = JSON.parse(r.details); const w = whyWords(db, d); return w && { ...w, text: `${d.block} at ${d.x} ${d.y} ${d.z}: ${w.text}` }; }).filter(Boolean);
}
