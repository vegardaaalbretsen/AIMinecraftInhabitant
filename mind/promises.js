// Promises, requests and trust, all read from the event log. A promise is an exact fact: who, to whom, what, by when,
// and what the game must show for it to be kept. No model says whether it was. Trust moves only by logged events, so
// it can always be explained.
const DAY = 24000;
const when = (e) => (e.mc_day == null ? null : e.mc_day * DAY + (e.mc_time ?? 0));
const parsed = (r) => ({ ...r, details: typeof r.details === 'string' ? JSON.parse(r.details) : r.details });

/** What can show that a promise was kept. */
export const SHOWS = {
  gave: 'it has given them count of item, by hand', led: 'it has led them to x y z', followed: 'it has gone along with them, or come to them',
  waited: 'it has stood and waited', did: 'it has carried out the skill named in skill, such as sleeping in its bed', goal_done: 'the goal chosen in this answer is reached',
};

/** All promises with how they stand, oldest first. */
export function promises(log) {
  const ended = new Map(log.db.prepare("SELECT kind, details, id FROM events WHERE kind IN ('promise_kept','promise_broken','promise_lapsed')").all().map((r) => [JSON.parse(r.details).promise_id, r.kind.slice(8)]));
  return log.db.prepare("SELECT * FROM events WHERE kind = 'promise_made' ORDER BY id").all().map(parsed).map((e) => ({ id: e.id, made_day: e.mc_day, made: when(e), ...e.details, state: ended.get(e.id) ?? 'open' }));
}

/** How a promise stands now: {state:'kept'|'broken'|'lapsed', event_id, why}, or null while it is still open. `present` says whether somebody was near lately. */
export function outcome(log, p, where, present = () => true) {
  const after = (kind) => log.db.prepare('SELECT * FROM events WHERE id > ? AND kind = ? ORDER BY id').all(p.id, kind).map(parsed);
  const s = p.shows ?? {};
  if (p.by !== 'self') {
    let n = 0; for (const e of after('received')) if (e.details.from === p.by && (!s.item || e.details.item === s.item)) { n += e.details.count ?? 1; if (n >= (s.count ?? 1)) return { state: 'kept', event_id: e.id, why: `${p.by} gave it ${n} ${s.item ?? 'of it'}` }; }
  } else if (s.kind === 'goal_done') {
    const e = after('goal_finished').find((x) => x.details.goal_id === p.goal_id); if (e) return { state: 'kept', event_id: e.id, why: 'the goal was reached' };
    const d = after('goal_dropped').find((x) => x.details.goal_id === p.goal_id); if (d) return { state: 'broken', event_id: d.id, why: `it gave the goal up: ${d.details.why}` };
  } else {
    const skill = { gave: 'give', led: 'lead', followed: 'follow', waited: 'wait', did: s.skill }[s.kind]; let n = 0;
    for (const e of after('action_result')) {
      const d = e.details; if (!d.ok || (d.skill !== skill && !(s.kind === 'followed' && d.skill === 'lead')) || (['give', 'lead', 'follow'].includes(skill) && d.args?.player !== p.to)) continue;
      if (s.kind === 'gave') { if (s.item && d.args.item !== s.item) continue; n += d.args.count ?? 1; if (n < (s.count ?? 1)) continue; }
      if (s.kind === 'led' && s.x != null && Math.hypot(d.args.x - s.x, d.args.z - s.z) > 8) continue;
      return { state: 'kept', event_id: e.id, why: s.kind === 'gave' ? `it gave ${p.to} ${n} ${s.item}` : `it ${s.kind === 'led' ? `led ${p.to} there` : s.kind === 'waited' ? 'waited' : s.kind === 'did' ? `did it (${s.skill})` : `went with ${p.to}`}` };
    }
  }
  const now = where?.mc_day == null ? null : where.mc_day * DAY + (where.mc_time ?? 0);
  if (now == null || p.due == null || now <= p.due) return null;
  // nobody can be given anything who went away before the time was up
  if (p.by === 'self' && s.kind !== 'goal_done' && !present(p.to)) return { state: 'lapsed', event_id: null, why: `${p.to} was not there any more` };
  return { state: 'broken', event_id: null, why: 'the time was up and it was not done' };
}

/** Requests that have had no answer, oldest first. */
export function openRequests(log, size = null) {
  return log.db.prepare("SELECT * FROM events WHERE kind = 'request_heard' AND id NOT IN (SELECT json_extract(details, '$.request_id') FROM events WHERE kind = 'request_answered') ORDER BY id").all().map(parsed)
    .map((e) => ({ id: e.id, day: e.mc_day, ...e.details })).filter((r) => !size || r.size === size);
}

/** What moves its trust in somebody, each with the event that did. */
export function trust(log, name) {
  const why = [];
  const add = (e, by, text) => why.push({ id: e.id, day: e.mc_day, by, text });
  const made = new Map(promises(log).map((p) => [p.id, p])); let gifts = 0;
  const rows = log.db.prepare("SELECT * FROM events WHERE kind IN ('received','damaged','promise_kept','promise_broken') AND instr(details, ?) ORDER BY id").all(name).map(parsed);
  for (const e of rows) {
    const d = e.details; const p = made.get(d.promise_id);
    if (e.kind === 'received' && d.from === name && gifts++ < 5) add(e, 0.1, `gave it ${d.count ?? 1} ${d.item}`);
    else if (e.kind === 'damaged' && d.by === name) add(e, -0.25, `hit it for ${d.amount} health`);
    else if (p?.by === name) add(e, e.kind === 'promise_kept' ? 0.2 : -0.3, `${e.kind === 'promise_kept' ? 'kept' : 'broke'} a promise: ${p.what}`);
  }
  const level = Math.round(Math.max(-1, Math.min(1, why.reduce((s, w) => s + w.by, 0))) * 100) / 100;
  return { level, word: level <= -0.5 ? 'does not trust them at all' : level < -0.1 ? 'is wary of them' : level <= 0.1 ? 'has no reason yet to trust or distrust them' : level < 0.5 ? 'trusts them a little' : 'trusts them', why };
}

/** A time by which, in words. */
export function dueWords(p, where) {
  if (p.due == null) return 'at no set time';
  if (where?.mc_day == null) return `by day ${Math.floor(p.due / DAY)}`;
  const left = Math.round((p.due - (where.mc_day * DAY + (where.mc_time ?? 0))) / 1200);
  return left <= 0 ? 'now overdue' : left < 40 ? `within ${left} minutes` : `by day ${Math.floor(p.due / DAY)}`;
}
export const describePromise = (p, where) => (p.by === 'self' ? `it promised ${p.to} on day ${p.made_day}: ${p.what} (${p.state === 'open' ? dueWords(p, where) : p.state}${p.state === 'open' ? `; kept when ${showWords(p.shows)}` : ''})`
  : `${p.by} promised it on day ${p.made_day}: ${p.what} (${p.state === 'open' ? dueWords(p, where) : p.state})`);
const showWords = (s = {}) => ({ gave: `it has given them ${s.count ?? 1} ${s.item} (give)`, led: `it has led them${s.x != null ? ` to ${s.x} ${s.y} ${s.z}` : ' there'} (lead)`, followed: 'it has gone with them (follow)', waited: 'it has waited (wait)', did: `it has done it (${s.skill})`, goal_done: 'that goal is reached' }[s.kind] ?? 'it is done');

/** What is wrong with a promise a model wrote, or null. */
export function promiseProblem(p) {
  const s = p?.shows; if (!s || !SHOWS[s]) return `shows must be one of ${Object.keys(SHOWS).join(', ')}`;
  if (s === 'gave' && (!p.item || !(p.count >= 1))) return 'a promise to give needs item and count';
  if (s === 'led' && ![p.x, p.y, p.z].every(Number.isFinite)) return 'a promise to lead somebody needs x, y and z';
  if (s === 'did' && !p.skill) return 'a promise shown by did needs the name of the skill in skill';
  if (!(p.minutes > 0)) return 'minutes must say within how many minutes it will be done';
  return null;
}
