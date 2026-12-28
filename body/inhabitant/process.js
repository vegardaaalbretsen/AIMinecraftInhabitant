// Runs one body as a child process of the supervisor. Events go to the parent over IPC, and the parent's
// requests (interface.js) are answered over IPC. Exits with code 1 when the connection is lost, so the
// supervisor can start it again.
import { startBody } from './body.js';
import { whereIs } from './interface.js';

const opts = JSON.parse(process.env.INHABITANT_BODY ?? '{}');
const send = (msg) => { try { process.send?.(msg); } catch { /* parent gone */ } };
let bot = null;
let body = null;
const emit = (kind, details = {}) => send({ type: 'event', kind, details, where: whereIs(bot) });
const reply = (id, ok, valueOrError) => send(ok ? { type: 'reply', id, ok, value: valueOrError } : { type: 'reply', id, ok, error: String(valueOrError) });

async function handle(m) {
  if (m.name === 'quit') { reply(m.id, true, null); bot?.quit(); setTimeout(() => process.exit(0), 500); return; }
  if (!body) { reply(m.id, false, 'the body is not in the game yet'); return; }
  switch (m.name) {
    case 'do_skill': reply(m.id, true, await body.runner.run(m.args?.skill, m.args?.args ?? {})); break;
    case 'stop': await body.runner.stop(); reply(m.id, true, null); break;
    case 'perceive': reply(m.id, true, body.perceive()); break;
    case 'unknown_names': reply(m.id, true, body.unknownNames(m.args ?? {})); break;
    case 'survey': reply(m.id, true, body.survey(m.args ?? {})); break;
    case 'say': reply(m.id, true, body.say(m.args ?? {})); break;
    case 'room': reply(m.id, true, body.room(m.args ?? {})); break;
    case 'skills': reply(m.id, true, body.skills()); break;
    default: reply(m.id, false, `Unknown request ${m.name}`);
  }
}

process.on('message', (m) => {
  // 'command' is the phase 00 name for a request; the supervisor still sends quit that way.
  if (m?.type !== 'request' && m?.type !== 'command') return;
  handle(m).catch((err) => reply(m.id, false, err?.stack ?? err));
});
process.on('disconnect', () => { bot?.quit(); process.exit(0); });

try {
  body = await startBody({ ...opts, emit: (k, d) => emit(k, d), onBot: (b) => { bot = b; } });
  setInterval(() => send({ type: 'heartbeat', where: whereIs(bot), health: bot.health, food: bot.food, sleeping: !!bot.isSleeping, skill: body.runner.current() }), 5000).unref();
  bot.on('end', () => setTimeout(() => process.exit(1), 200));
} catch (err) {
  emit('disconnected', { reason: String(err?.message ?? err) });
  setTimeout(() => process.exit(1), 200);
}
