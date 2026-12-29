// The no-repeat rule: an action that just failed, in the same place, for the same reason, is blocked
// until something has changed. This rule blocks a repeat; it never picks another action. The Planner does that.
//
// What has to change depends on why it failed:
// - refused before it started (needs_missing): what the skill says can change the answer (its retry_when).
//   Digging a spot that is already empty stays blocked while it picks up drops; a craft without ingredients is
//   unblocked as soon as it carries something new.
// - not found or unreachable: what it carries, or the kinds of blocks it sees.
// - other failures: what it carries.
// Always also where it stands (an 8x8x8 cell) and the Minecraft day.
//
// An action cut off by a danger reflex (self_preservation or self_defense) is blocked for DANGER_MS wherever it
// stands: the danger is still near, and going straight back walks into it again. It cost Halvor his life to a
// creeper after six tries at the same dig.

const CELL = 8;
const SIGHT_MATTERS = new Set(['not_found', 'unreachable']);
const DANGER_REFLEX = /self_preservation|self_defense/;
export const DANGER_MS = 90_000;
/** Looking changes nothing by itself: a second look from the same place at the same things is a repeat, though it `succeeds`. */
const LOOKING = new Set(['look_around']);
/** What lies in a chest does not change by looking at it again. One of them opened the same chest sixteen times in a day for wool that was promised him. */
const IN_CHESTS = new Set(['look_in', 'take']);
export const CHEST_MS = 480_000; const AT_IT = 6; // how long a look in a chest holds good, and how near to it somebody else is taken to have been at it
const DEFAULT_RETRY = ['inventory'];

export class NoRepeat {
  /** @param {{name:string, retry_when?:string[]}[]} skills */
  constructor(skills = [], now = () => Date.now()) {
    /** @type {Map<string, {skill:string, args:object, reason:string, missing?:string[], parts:string[], sig:string, at:string, until?:number, by?:string}>} */
    this.failed = new Map();
    this.now = now;
    this.setSkills(skills);
  }

  setSkills(skills) { this.retry = new Map((skills ?? []).map((s) => [s.name, s.retry_when ?? DEFAULT_RETRY])); }

  /**
   * Records a result. Failures are remembered, and looks; any other success clears the entries for that action.
   * The place is where it chose the action; the state to compare later is the one right after it failed.
   */
  record(skill, args, result, before, after = before) {
    if (IN_CHESTS.has(skill) && (skill === 'look_in' ? result.ok : result.reason === 'not_found')) {
      const at = this.now(); this.failed.set(chestKey(skill, args), { skill, args, reason: 'same_chest', parts: [], sig: '', at: new Date(at).toISOString(), since: at, until: at + CHEST_MS, ...(Number.isFinite(+args?.x) && args?.x != null ? {} : { near: before?.where }) });
      return;
    }
    const key = actionKey(skill, args, before);
    if (result.ok && LOOKING.has(skill)) {
      const parts = ['time']; // what comes into view later it perceives without turning round; creatures and kinds of blocks flicker in and out
      this.failed.set(actionKey(skill, args, after), { skill, args, reason: 'nothing_new', parts, sig: signature(after, parts), at: new Date().toISOString() });
      return;
    }
    if (result.ok) { this.failed.delete(key); this.failed.delete(dangerKey(skill, args)); return; }
    if (result.reason === 'interrupted') {
      const by = String(result.details?.by ?? '');
      if (!DANGER_REFLEX.test(by)) return;
      const at = this.now();
      this.failed.set(dangerKey(skill, args), { skill, args, reason: 'interrupted', by: by.replace(/^mode:/, ''), parts: [], sig: '', at: new Date(at).toISOString(), until: at + DANGER_MS });
      return;
    }
    // Being stopped, replaced or killed says nothing about the action itself.
    if (['stopped', 'replaced', 'died', 'body_gone'].includes(result.reason)) return;
    // Work that got somewhere and ran out of time is not a failure to repeat: it goes on where it stopped.
    if ((result.details?.placed > 0 && !result.details.out_of && !result.details.stuck) || result.details?.got > 0) return;
    const parts = this.#parts(skill, result.reason);
    this.failed.set(key, { skill, args, reason: result.reason, missing: result.missing, parts, sig: signature(after, parts), at: new Date().toISOString() });
  }

  /** The failure that blocks this action now, or null. */
  blocked(skill, args, perception) {
    this.seen(perception);
    for (const key of [dangerKey(skill, args), chestKey(skill, args), actionKey(skill, args, perception)]) {
      const e = this.failed.get(key);
      if (e && !elsewhere(e, perception?.where) && this.#holds(key, e, perception)) return e;
    }
    return null;
  }

  /** Somebody at a chest may have put something in it: then a new look is worth it. Called with every look at the world. */
  seen(perception) {
    const people = (perception?.entities ?? []).filter((e) => e.kind === 'player' && Number.isFinite(e.x)); if (!people.length) return;
    for (const [key, e] of this.failed) if (e.reason === 'same_chest') { const c = Number.isFinite(+e.args?.x) && e.args?.x != null ? e.args : perception.where; if (people.some((o) => Math.hypot(o.x - c.x, o.z - c.z) <= AT_IT)) this.failed.delete(key); }
  }

  /** It put something in itself, or gave a word that changes things: look again. */
  chestsChanged() { for (const [key, e] of this.failed) if (e.reason === 'same_chest') this.failed.delete(key); }

  /** Every action still blocked from where it stands now, for the Planner's prompt. */
  list(perception) {
    const here = cell(perception?.where);
    const out = [];
    for (const [key, e] of this.failed) {
      if (elsewhere(e, perception?.where) || !this.#holds(key, e, perception)) continue;
      if (e.until || key.endsWith(`@${here}`)) out.push({ skill: e.skill, args: e.args, reason: e.reason, missing: e.missing, by: e.by, ...(e.since ? { ago_s: Math.round((this.now() - e.since) / 1000) } : {}) });
    }
    return out;
  }

  #parts(skill, reason) {
    if (reason === 'needs_missing') return this.retry.get(skill) ?? DEFAULT_RETRY;
    return SIGHT_MATTERS.has(reason) ? ['inventory', 'sight'] : ['inventory'];
  }

  /** Whether the entry still blocks. Entries that no longer hold are dropped. */
  #holds(key, e, perception) {
    const ok = e.until ? this.now() < e.until : e.sig === signature(perception, e.parts);
    if (!ok) this.failed.delete(key);
    return ok;
  }
}

export function actionKey(skill, args, perception) {
  return `${skill}:${stable(args)}@${cell(perception?.where)}`;
}
const chestKey = (skill, args) => `${skill}:${stable(args)}!chest`;
/** With no chest named, the chests round about were looked through: that says nothing of those at another place. */
const elsewhere = (e, w) => !!e.near && Number.isFinite(e.near.x) && Number.isFinite(w?.x) && Math.hypot(e.near.x - w.x, e.near.z - w.z) > 16;
const dangerKey = (skill, args) => `${skill}:${stable(args)}!danger`;

/**
 * What has to change before a failed action may be tried again: always where it stands and the day, plus the
 * parts named. Creatures count only when asked for: they wander in and out of sight every few seconds.
 */
export function signature(p, parts = DEFAULT_RETRY) {
  const out = [cell(p?.where), p?.where?.mc_day ?? '?'];
  for (const part of parts) {
    if (part === 'inventory') out.push(Object.entries(p?.inventory ?? {}).sort().map(([k, v]) => `${k}=${v}`).join(','));
    else if (part === 'sight') out.push(Object.keys(p?.blocks ?? {}).sort().join(','));
    else if (part === 'creatures') out.push([...new Set((p?.entities ?? []).filter((e) => e.hostile).map((e) => e.name))].sort().join(','));
    else if (part === 'body') out.push(`${p?.health}/${p?.food}`);
    else if (part === 'time') out.push(p?.is_day ? 'day' : 'night');
  }
  return out.join('|');
}

const cell = (w) => (w?.x == null ? '?' : `${Math.floor(w.x / CELL)},${Math.floor(w.y / CELL)},${Math.floor(w.z / CELL)}`);
const stable = (o) => JSON.stringify(Object.fromEntries(Object.entries(o ?? {}).filter(([k]) => !k.startsWith('_')).sort()));
