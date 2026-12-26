// The one small interface between mind and body (rule 10).
//
// Body -> mind: events, each {type:'event', kind, details, where}
//   connected, spawned, disconnected, kicked, death, respawned, slept, woke, phantom_seen,
//   mode_interrupted, reflex_gave_up, blocked_command
//   and every few seconds {type:'heartbeat', where, health, food, sleeping}.
// Mind -> body: commands, each {type:'command', id, name, args}; answered by {type:'result', id, ok, value|error}.
//   Phase 00 has only: 'quit'. Later phases add skills here, never raw Mineflayer access.
//
// `where` is {mc_day, mc_time, dimension, x, y, z}, all from what the bot itself can see.
export const BODY_EVENTS = ['connected', 'spawned', 'disconnected', 'kicked', 'death', 'respawned', 'slept', 'woke',
  'phantom_seen', 'mode_interrupted', 'reflex_gave_up', 'blocked_command'];
export const BODY_COMMANDS = ['quit'];

/** @param {any} bot */
export function whereIs(bot) {
  const p = bot?.entity?.position;
  return {
    mc_day: bot?.time?.day ?? null,
    mc_time: bot?.time?.timeOfDay ?? null,
    dimension: bot?.game?.dimension ?? null,
    x: p ? round(p.x) : null, y: p ? round(p.y) : null, z: p ? round(p.z) : null,
  };
}
const round = (v) => Math.round(v * 100) / 100;
