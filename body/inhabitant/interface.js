// The one small interface between mind and body (rule 10). Described for people in docs/INTERFACE.md.
//
// Mind -> body: requests, each {type:'request', id, name, args}; answered by {type:'reply', id, ok, value|error}.
//   do_skill {skill, args}  runs one skill and replies when it ends, with a SkillResult. A newer do_skill
//                           replaces a running one; the old one then ends with reason 'replaced'.
//   stop {}                 stops the running skill, if any. Reflexes keep working.
//   perceive {}             replies with a Perception: only what a player in its place could see.
//   skills {}               replies with the skills: name, description, argument types, time limit.
//   survey {design, x, y, z, facing, look?}  with look, only what the design looks like on paper (build/picture.js). It holds a design against its site and changes nothing: what it takes, what
//                           stands already, what is in the way, or the questions the design leaves open.
//   room {x, y, z}         what stands round the bed there: roof, open sides, walls, what is inside and what outside.
//   say {text, to}         says a line to everybody near, or to one player alone from any distance. Never a command.
//   unknown_names {items, blocks}  which of these names the game does not have, each with names that come close.
//   quit {}                 leaves the game; the process exits.
//
// Body -> mind: events, each {type:'event', kind, details, where}, and every few seconds
//   {type:'heartbeat', where, health, food, sleeping, skill}.
//
// `where` is {mc_day, mc_time, dimension, x, y, z}, all from what the bot itself can see.
export const BODY_EVENTS = ['connected', 'spawned', 'disconnected', 'kicked', 'death', 'respawned', 'slept', 'woke',
  'phantom_seen', 'mode_interrupted', 'reflex_gave_up', 'blocked_command',
  'damaged', 'danger', 'reflex_started', 'reflex_finished', 'received', 'thrown_near', 'container_seen', 'block_placed', 'dug_out',
  'heard', 'person_near', 'person_left'];
export const BODY_REQUESTS = ['do_skill', 'stop', 'perceive', 'skills', 'survey', 'room', 'say', 'unknown_names', 'quit'];

/**
 * Why a skill did not finish. Always one of these words, never only "failed".
 * The message beside it says more, in the body's own words.
 */
export const FAIL_REASONS = [
  'unknown_skill',  // no skill by that name
  'bad_args',       // the arguments are missing or wrong
  'needs_missing',  // something the skill needs is not there; `missing` lists it
  'not_found',      // what it looked for is not anywhere it has seen
  'unreachable',    // it could not get there
  'no_tool',        // it lacks a tool that can do it
  'interrupted',    // a reflex took over (danger, drowning, being stuck)
  'stopped',        // the mind asked it to stop
  'replaced',       // the mind sent a newer action
  'timeout',        // it took longer than the skill allows
  'died',           // it died while doing it
  'not_finished',   // it ended, but the game does not show the result
  'wandered_off',   // the player it was leading went away and did not come back
  'error',          // the code threw; the message has the error
];

/**
 * @typedef {{mc_day:number|null, mc_time:number|null, dimension:string|null, x:number|null, y:number|null, z:number|null}} Where
 * @typedef {{ok:boolean, skill:string, args:object, reason?:string, missing?:string[], message:string,
 *            gained?:Record<string,number>, lost?:Record<string,number>, ms:number, details?:object}} SkillResult
 */

/** @param {any} bot @returns {Where} */
export function whereIs(bot) {
  const p = bot?.entity?.position;
  const t = bot?.time;
  const known = t && Number.isFinite(t.timeOfDay) && Number.isFinite(t.day); // null until the server first sends the time
  return {
    mc_day: known ? t.day : null,
    mc_time: known ? t.timeOfDay : null,
    dimension: bot?.game?.dimension ?? null,
    x: p ? round(p.x) : null, y: p ? round(p.y) : null, z: p ? round(p.z) : null,
  };
}
const round = (v) => Math.round(v * 100) / 100;
