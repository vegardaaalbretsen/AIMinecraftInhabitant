// The no-repeat rule: an action that just failed, in the same place, for the same reason, is blocked
// until something has changed. "Something" is what it carries, where it stands and the Minecraft day; for a failure
// to find or reach something, also the kinds of blocks it can see. Creatures are left out: they wander in and out
// of sight every few seconds. What it sees is left out for other failures, because that list grows all the time
// and would unblock every action at once.
// This rule blocks a repeat; it never picks another action. The Planner does that.

const CELL = 8;
const SIGHT_MATTERS = new Set(['not_found', 'unreachable']); // blocks: actions within the same 8x8x8 cell count as the same place

export class NoRepeat {
  constructor() { /** @type {Map<string, {skill:string, args:object, reason:string, sig:string, at:string}>} */ this.failed = new Map(); }

  /**
   * Records a result. Only failures are remembered; a success at the same spot clears the entry.
   * The place is where it chose the action; the state to compare later is the one right after it failed.
   */
  record(skill, args, result, before, after = before) {
    const key = actionKey(skill, args, before);
    if (result.ok) { this.failed.delete(key); return; }
    // Being stopped, replaced or killed says nothing about the action itself.
    if (['stopped', 'replaced', 'died', 'interrupted'].includes(result.reason)) return;
    this.failed.set(key, { skill, args, reason: result.reason, missing: result.missing, sig: signature(after, result.reason), at: new Date().toISOString() });
  }

  /** The failure that blocks this action now, or null. */
  blocked(skill, args, perception) {
    const e = this.failed.get(actionKey(skill, args, perception));
    if (!e) return null;
    if (e.sig !== signature(perception, e.reason)) { this.failed.delete(actionKey(skill, args, perception)); return null; }
    return e;
  }

  /** Every action still blocked from where it stands now, for the Planner's prompt. */
  list(perception) {
    const here = cell(perception?.where);
    const out = [];
    for (const [key, e] of this.failed) {
      if (e.sig !== signature(perception, e.reason)) { this.failed.delete(key); continue; }
      if (key.endsWith(`@${here}`)) out.push({ skill: e.skill, args: e.args, reason: e.reason, missing: e.missing });
    }
    return out;
  }
}

export function actionKey(skill, args, perception) {
  return `${skill}:${stable(args)}@${cell(perception?.where)}`;
}

/** What has to change before a failed action may be tried again. */
export function signature(p, reason = null) {
  const inv = Object.entries(p?.inventory ?? {}).sort().map(([k, v]) => `${k}=${v}`).join(',');
  const parts = [cell(p?.where), p?.where?.mc_day ?? '?', inv];
  if (SIGHT_MATTERS.has(reason)) parts.push(Object.keys(p?.blocks ?? {}).sort().join(','));
  return parts.join('|');
}

const cell = (w) => (w?.x == null ? '?' : `${Math.floor(w.x / CELL)},${Math.floor(w.y / CELL)},${Math.floor(w.z / CELL)}`);
const stable = (o) => JSON.stringify(Object.fromEntries(Object.entries(o ?? {}).filter(([k]) => !k.startsWith('_')).sort()));
