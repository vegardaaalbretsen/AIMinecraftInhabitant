// Runs one body as a child process of the supervisor. Events go to the parent over IPC.
// Exits with code 1 when the connection is lost, so the supervisor can start it again.
import { startBody, whereIs } from './body.js';

const opts = JSON.parse(process.env.INHABITANT_BODY ?? '{}');
const send = (msg) => { try { process.send?.(msg); } catch { /* parent gone */ } };
let bot = null;
const emit = (kind, details = {}) => send({ type: 'event', kind, details, where: whereIs(bot) });

process.on('message', (m) => {
  if (m?.type !== 'command') return;
  if (m.name === 'quit') { send({ type: 'result', id: m.id, ok: true }); bot?.quit(); setTimeout(() => process.exit(0), 500); }
  else send({ type: 'result', id: m.id, ok: false, error: `Unknown command ${m.name}` });
});
process.on('disconnect', () => { bot?.quit(); process.exit(0); });

try {
  const body = await startBody({ ...opts, emit: (k, d) => emit(k, d) });
  bot = body.bot;
  setInterval(() => send({ type: 'heartbeat', where: whereIs(bot), health: bot.health, food: bot.food, sleeping: !!bot.isSleeping }), 5000).unref();
  bot.on('end', () => setTimeout(() => process.exit(1), 200));
} catch (err) {
  emit('disconnected', { reason: String(err?.message ?? err) });
  setTimeout(() => process.exit(1), 200);
}
