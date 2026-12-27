// The goals it holds: several at once, of any size, one of them being worked on. What is open is read from the log, so
// it outlives everything. Only the Director opens, changes or closes a goal (rule 3), and says why.
export const LASTS = ['whim', 'days', 'weeks'];
export const GOAL_EVENTS = ['goal_set', 'goal_resumed', 'goal_finished', 'goal_dropped'];

/** @param {{id:number, kind:string, mc_day?:number, details:any}[]} events oldest first @returns {{open:object[], current:object|null}} */
export function goalsFrom(events) {
  const open = new Map(); let current = null;
  for (const { id, kind, mc_day: day, details: d } of events) {
    if (kind === 'goal_set') {
      if (!d.lasts) open.clear(); // a goal from before there could be several took the place of the last one
      open.set(id, { id, goal: d.goal, reason: d.reason, gives_up: d.gives_up ?? null, lasts: d.lasts ?? null, since_day: day ?? null });
      if (!d.not_yet) current = id;
    } else if (kind === 'goal_resumed') current = d.goal_id;
    else { open.delete(d.goal_id); if (current === d.goal_id) current = null; }
  }
  return { open: [...open.values()], current: open.get(current) ?? null };
}

/** The open goals as the Director reads them. `planOf` gives the plan of a goal, or null. */
export function describeGoals(open, current, planOf) {
  if (!open.length) return 'None yet.';
  return open.map((g) => {
    const plan = planOf(g.id); const done = plan?.parts.filter((p) => p.done).length;
    return `- goal ${g.id}${g.id === current?.id ? ' (BEING WORKED ON)' : ''}: ${g.goal}\n  Reason: ${g.reason}${g.gives_up ? `\n  Willing to give up for it: ${g.gives_up}` : ''}\n  ${[g.lasts && `meant as: ${g.lasts}`, g.since_day != null && `held since day ${g.since_day}`, plan ? `its plan has ${done} of ${plan.parts.length} parts done` : 'it has no plan yet'].filter(Boolean).join('; ')}`;
  }).join('\n');
}
