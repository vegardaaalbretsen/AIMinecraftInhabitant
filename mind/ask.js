// Asking for help. It is an action like any other: the Planner chooses it, the Talker says it, and the one who is asked
// weighs it as any request and says yes, no or names a price. Nothing here says when to ask, or for what.
const GAP_MS = 180_000; // the same one is not asked again before this, unless they have answered

export const ASK = {
  name: 'ask', timeout_s: 60, retry_when: ['time'], args: { player: 'string', what: 'string' },
  description: 'Ask somebody who is in this world for help, near or far, in the chat: player is who, what is everything that is wanted, in full: which things and how many, a hand with which work and where, a question, or something to do together, and what it would give or do in return if anything. It goes on with its own work until the answer comes. They may say no.',
};

import { addressed } from './talk.js';

const answerTo = (log, e) => { const others = new Set(log.db.prepare("SELECT DISTINCT json_extract(details, '$.from') n FROM events WHERE kind = 'heard'").all().map((r) => r.n)); others.delete(e.to);
  return log.db.prepare("SELECT mc_day, json_extract(details, '$.text') text FROM events WHERE kind = 'heard' AND id > ? AND json_extract(details, '$.from') = ? ORDER BY id LIMIT 12").all(e.said_id, e.to).find((r) => !addressed(r.text, [...others]).length); };

/** What stands in the way of asking, or null. */
export function askProblem(log, { player, what }, online, own = [], now = Date.now()) {
  if (typeof player !== 'string' || !player.trim()) return 'player, the name of whom to ask';
  if (typeof what !== 'string' || !what.trim()) return 'what, that which it asks for';
  if (own.includes(player)) return 'somebody else than itself to ask';
  if (online && !online.includes(player)) return `${player} in this world just now (in it are: ${online.join(', ') || 'nobody else'})`;
  // names that begin alike: the words were for one of them, and went to the other
  const meant = /^\s*([\w]+)[,!:]/.exec(what)?.[1]?.toLowerCase(); const other = meant && meant !== player.toLowerCase() && online?.find((n) => n.toLowerCase() === meant);
  if (other) return `the right player: the words are to ${other}, and player is ${player}, who is somebody else`;
  const last = asks(log).findLast((a) => a.to === player);
  if (last && now - Date.parse(last.real_time) < GAP_MS && !answerTo(log, last)) return `an answer from ${player} to what it asked a moment ago`;
  return null;
}

const asks = (log, n = 5) => log.db.prepare("SELECT id, real_time, mc_day, details FROM events WHERE kind = 'asked_for_help' ORDER BY id DESC LIMIT ?").all(n).reverse().map((r) => ({ ...r, ...JSON.parse(r.details) }));

/** What it asked of others lately, and what they said to that. */
export function describeAsks(log, called = (n) => n) {
  return asks(log).map((a) => { const r = answerTo(log, a); return `- on day ${a.mc_day} it asked ${called(a.to)} for help: ${a.what}. ${r ? `The next thing they said: "${r.text}"` : 'No answer yet'}`; });
}
