// Runs one skill at a time under the skill contract (skills.js), and turns what happened into a SkillResult.
// It runs through Mindcraft's ActionManager, so the reflexes (modes) can interrupt it as they would any action.
import Vec3 from 'vec3';
import { SKILLS, checkArgs, inv } from './skills.js';
import { watchEffort } from './effort.js';
import { isSheltered, syncInventory } from '../src/agent/library/skills.js';

/** Sorts a Mindcraft log message into a reason, for skills that ended without the game showing them finished. */
export function reasonFromMessage(msg) {
  const m = String(msg ?? '');
  if (/right tools?|need a .*pickaxe|cannot harvest|can't harvest/i.test(m)) return 'no_tool';
  if (/wandered off/i.test(m)) return 'wandered_off';
  if (/no path|cannot reach|could not reach|can.t reach|unreachable|took to long|too far|stuck/i.test(m)) return 'unreachable'; // not "Found a path", which says it went
  if (/could not find|no .* nearby|not find|none found|nothing to/i.test(m)) return 'not_found';
  if (/do not have|don't have|not enough|missing/i.test(m)) return 'needs_missing';
  return 'not_finished';
}

/** Counts that went up and down between two inventories. */
export function inventoryChange(before, after) {
  const gained = {}; const lost = {};
  for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const d = (after[k] ?? 0) - (before[k] ?? 0);
    if (d > 0) gained[k] = d; else if (d < 0) lost[k] = -d;
  }
  return { gained, lost };
}

/**
 * @param {{bot:any, actions:any, emit:Function, now?:()=>number}} o
 *   actions is Mindcraft's ActionManager (via the body's shim).
 */
export function createRunner({ bot, actions, now = () => Date.now() }) {
  let current = null; // {skill, args, endedBy:null|'stopped'|'replaced', died:false}

  bot.on('death', () => { if (current) current.died = true; });

  async function stopCurrent(why) {
    if (!current) return;
    current.endedBy = why;
    await actions.stop();
  }

  /** @returns {Promise<import('./interface.js').SkillResult>} */
  async function run(name, args = {}) {
    const started = now();
    const result = (ok, extra) => ({ ok, skill: name, args: publicArgs(args), message: '', ms: now() - started, ...extra });
    const skill = SKILLS[name];
    if (!skill) return result(false, { reason: 'unknown_skill', message: `There is no skill called ${name}.` });
    const bad = checkArgs(skill, args);
    if (bad) return result(false, { reason: 'bad_args', message: bad });
    let missing;
    try { missing = skill.needs(bot, args); } catch (e) { return result(false, { reason: 'error', message: `needs check threw: ${e.message}` }); }
    if (missing.length) return result(false, { reason: 'needs_missing', missing, message: `Missing: ${missing.join(', ')}.` });

    if (current) await stopCurrent('replaced');
    const me = { skill: name, args, endedBy: null, died: false };
    current = me;
    const before = inv(bot); const spot = /^(dig|place)$/.test(name) && [args.x, args.y, args.z].every(Number.isFinite) ? new Vec3(Math.floor(args.x), Math.floor(args.y), Math.floor(args.z)) : null; const stood = () => { try { return bot.blockAt(spot, false)?.name ?? null; } catch { return null; } }; const was = spot && stood();
    actions.timedout = false; // Mindcraft never resets this flag after a timeout
    let details;
    const effort = watchEffort(bot); if (bot.inhabitant) bot.inhabitant.doing = name;
    const r = await actions.runAction(`action:${name}`, async () => { details = await skill.run(bot, args); }, { timeout: skill.timeout_s / 60 });
    // a skill that broke off with a furnace or a chest open: while a window is open its pockets are not told anew, and one
    // mined 129 stone and thought he had none of it
    if (current === me && bot.currentWindow) { try { bot.closeWindow(bot.currentWindow); await syncInventory(bot); } catch { /* closed by itself */ } }
    if (current === me) { current = null; if (bot.inhabitant) bot.inhabitant.doing = null; }
    const is = was && stood(); if (is && is !== was) { bot.inhabitant?.hand?.note(spot, was, is); bot.inhabitant?.leftovers?.byHand?.(spot, is); }
    const change = inventoryChange(before, inv(bot)); const byHand = effort();
    const base = { message: [String(r.message ?? '').replace(/^Action output:\n/, '').slice(-1500), byHand].filter(Boolean).join('\n'), ...change, details: details && typeof details === 'object' ? details : undefined };
    let left = []; try { left = isSheltered(bot) ? [] : bot.inhabitant?.leftovers?.since?.(started) ?? []; } catch { /* the world is not there */ }
    if (left.length) base.details = { ...(base.details ?? {}), left_standing: left.slice(0, 4) };

    if (me.died) return result(false, { ...base, reason: 'died' });
    // The game decides (rule 5): a skill stopped, cut off or timed out just after the work was done has finished.
    let finished = false; let checkError = null;
    try { finished = !!skill.done(bot, args, before); } catch (e) { checkError = e; }
    if (finished) return result(true, base);
    if (me.endedBy) return result(false, { ...base, reason: me.endedBy });
    if (r.timedout) return result(false, { ...base, reason: 'timeout' });
    if (r.interrupted) return result(false, { ...base, reason: 'interrupted', details: { ...(base.details ?? {}), by: actions.currentActionLabel || bot.inhabitant?.lastReflex || null } });
    if (!r.success) {
      // a skill that throws may say why in words the reasons know (`wandered off`, `no path`)
      const why = reasonFromMessage(base.message);
      return result(false, { ...base, reason: why === 'not_finished' ? 'error' : why });
    }
    if (checkError) return result(false, { ...base, reason: 'error', message: `finish check threw: ${checkError.message}` });
    return result(false, { ...base, reason: reasonFromMessage(base.message) });
  }

  return {
    run,
    stop: () => stopCurrent('stopped'),
    current: () => (current ? { skill: current.skill, args: publicArgs(current.args) } : null),
  };
}

/** Arguments without the skills' own notes (keys starting with _). */
const publicArgs = (a) => Object.fromEntries(Object.entries(a ?? {}).filter(([k]) => !k.startsWith('_')));
