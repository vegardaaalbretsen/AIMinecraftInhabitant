// The goals it holds: several at once, of any size, one of them being worked on. What is open is read from the log, so
// it outlives everything. Only the Director opens, changes or closes a goal (rule 3), and says why.
export const LASTS = ['whim', 'days', 'weeks'];
export const GOAL_EVENTS = ['goal_set', 'goal_resumed', 'goal_finished', 'goal_dropped'];

/** @param {{id:number, kind:string, mc_day?:number, details:any}[]} events oldest first @returns {{open:object[], current:object|null}} */
export function goalsFrom(events) {
  const open = new Map(); let current = null; let day = null;
  const leave = () => { const g = open.get(current); if (g) g.left_day = day; }; // worked on until then
  for (const { id, kind, mc_day, details: d } of events) {
    if (mc_day != null) day = Math.max(day ?? 0, mc_day); // a clock set back does not make a goal older
    if (kind === 'goal_set') {
      if (!d.lasts) open.clear(); // a goal from before there could be several took the place of the last one
      open.set(id, { id, goal: d.goal, reason: d.reason, gives_up: d.gives_up ?? null, serves: d.serves || null, lasts: d.lasts ?? null, since_day: day ?? null });
      if (d.not_yet) open.get(id).left_day = null; else { leave(); current = id; }
    } else if (kind === 'goal_resumed') { leave(); current = d.goal_id; }
    else { open.delete(d.goal_id); if (current === d.goal_id) current = null; }
  }
  return { open: [...open.values()], current: open.get(current) ?? null };
}

const SMALL = new Set('a an the and or of to in on at it is i my me he his him with for from by up go get that this then all be do not no one every its as was'.split(' '));
const words = (t) => new Set((String(t).toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => !SMALL.has(w)));
/** An open goal that says nearly the same: more than half of the words of both together. */
export function sameGoal(text, open) {
  const a = words(text);
  return open.find((g) => { const b = words(g.goal); const both = [...a].filter((w) => b.has(w)).length; return both && both / (a.size + b.size - both) > 0.5; }) ?? null;
}

/** The open goals as the Director reads them. `planOf` gives the plan of a goal, or null. */
export function describeGoals(open, current, planOf) {
  if (!open.length) return 'None yet.';
  return open.map((g, i) => {
    const twin = sameGoal(g.goal, open.slice(0, i));
    const plan = planOf(g.id); const done = plan?.parts.filter((p) => p.done).length;
    return `- goal ${g.id}${g.id === current?.id ? ' (BEING WORKED ON)' : ''}: ${g.goal}\n  Reason: ${g.reason}${g.serves ? `\n  For the dream: ${g.serves}` : ''}${g.gives_up ? `\n  Willing to give up for it: ${g.gives_up}` : ''}\n  ${[g.lasts && `meant as: ${g.lasts}`, g.since_day != null && `held since day ${g.since_day}`, g.id !== current?.id && (g.left_day != null ? `not worked on since day ${g.left_day}` : 'never worked on so far'), plan ? `its plan has ${done} of ${plan.parts.length} parts done` : 'it has no plan yet', twin && `it says nearly the same as goal ${twin.id}`].filter(Boolean).join('; ')}`;
  }).join('\n');
}
