// Answers a question about the character's past from its memory alone, and only when the events it names bear it out.
// Otherwise it does not remember. The Talker (prompt 04) will use this too.
import { parseAnswer } from './prompts.js';
import { checkLine, eventLine, withoutIds } from './nightshift.js';
import { LIVED, TALK } from './memory.js';

const SCHEMA = { type: 'object', additionalProperties: false, required: ['remembers', 'answer', 'event_ids'],
  properties: { remembers: { type: 'boolean' }, answer: { type: 'string' }, event_ids: { type: 'array', items: { type: 'integer' } } } };
const STOP = new Set('the and you did what when where who how many much was were your day time with that this from have has had for are first last which any ever'.split(' '));
/** What is asked in one word stands in the log in another. */
const SAME = { die: 'death', di: 'death', dead: 'death', kill: 'death', built: 'place', build: 'place', gave: 'received', given: 'received', promis: 'promise', slept: 'sleep' };
const words = (s) => [...new Set(String(s).toLowerCase().match(/[a-z]{3,}/g) ?? [])].filter((w) => !STOP.has(w)).map((w) => w.replace(/(ing|ed|es|s)$/, '')).map((w) => SAME[w] ?? w);

/** What memory offers for a question: exact facts, episodes, diary lines and the events of days it names. */
export function gather(memory, question, { embedding = null, where = null, events: most = 60, before = Infinity } = {}) {
  const { db, log } = memory; const w = words(question);
  const hits = (s) => { const t = s.toLowerCase(); return w.filter((x) => t.includes(x)).length; };
  const best = (rows, text, n) => rows.map((r) => ({ r, h: hits(text(r)) })).filter((x) => x.h).sort((a, b) => b.h - a.h).slice(0, n).map((x) => x.r);
  const facts = best(['place', 'person', 'promise', 'skill'].flatMap((a) => memory.facts(a)), (f) => `${f.about} ${f.subject} ${f.key} ${JSON.stringify(f.value)}`, 30);
  const episodes = memory.recall({ text: question, embedding, where, n: 10 });
  const days = [...question.matchAll(/\bdays? (\d+)/gi)].map((m) => Number(m[1]));
  const kinds = [...LIVED, ...TALK]; const marks = kinds.map(() => '?').join(',');
  const rows = days.length
    ? db.prepare(`SELECT id FROM events WHERE kind IN (${marks}) AND mc_day IN (${days.map(() => '?').join(',')}) ORDER BY id`).all(...kinds, ...days)
    : db.prepare(`SELECT id FROM events WHERE kind IN (${marks}) ORDER BY id`).all(...kinds);
  const all = rows.filter((r) => r.id < before).map((r) => log.get(r.id));
  if (!/\bfirst\b/i.test(question)) all.reverse(); // of those that fit equally well, the newest, unless it is asked about the first
  const events = days.length && all.length <= most + 20 ? all.sort((a, b) => a.id - b.id) : best(all, (e) => `${e.kind} ${JSON.stringify(e.details)}`, most).sort((a, b) => a.id - b.id);
  const diary = db.prepare('SELECT mc_day, lines FROM diary').all().flatMap((d) => JSON.parse(d.lines).map((l) => ({ ...l, day: d.mc_day })));
  return { facts, episodes, events, diary: best(diary, (l) => `day ${l.day} ${l.text}`, 15) };
}

export async function answer({ memory, queue, character, question, where = null }) {
  let embedding = null;
  try { embedding = (await queue.call('embedding', { input: [question] }, { kind: 'embed' })).vectors?.[0] ?? null; } catch { /* by words, then */ }
  const m = gather(memory, question, { embedding, where });
  const n = character.name; const ids = (l) => `[${l.map((i) => `#${i}`).join(' ')}]`;
  const res = await queue.call('talker', { temperature: 0.2, max_tokens: 1500, response_format: { type: 'json_schema', json_schema: { name: 'answer', strict: true, schema: SCHEMA } }, messages: [
    { role: 'system', content: `You are ${n}, asked about your own past. Answer in one to three sentences in your own voice, only from the memories below. Name the ids of the events that show the answer. Copy numbers and names exactly, as digits. An action_result with ok false did not happen. If the memories do not show the answer, or the question takes for granted something they do not show, set remembers to false and say so. Never fill a gap. Answer with JSON only.` },
    { role: 'user', content: `# Who you are\n${character.sheet.trim()}

# Facts\n${m.facts.map((f) => `- ${f.about}: ${f.subject}, ${f.key} = ${JSON.stringify(f.value)} (${f.how} on day ${f.mc_day}, last confirmed on day ${f.confirmed_day}) ${ids([f.event_id])}`).join('\n') || 'None that fit.'}

# What you remember\n${m.episodes.map((e) => `- day ${e.mc_day}: ${e.text} ${ids(e.event_ids)}`).join('\n') || 'Nothing that fits.'}

# From your diary\n${m.diary.map((l) => `- day ${l.day}: ${l.text} ${ids(l.event_ids)}`).join('\n') || 'Nothing that fits.'}

# From the log\n${m.events.map(eventLine).join('\n') || 'Nothing that fits.'}

# The question\n${question}` }] });
  const a = parseAnswer(res.text);
  a.answer = withoutIds(a.answer, a.event_ids).replace(/"\s*}\s*$/, ''); // it sometimes closes its answer twice
  if (!a.remembers) return { remembers: false, answer: a.answer, event_ids: [] };
  const offered = new Set([...m.events.map((e) => e.id), ...m.facts.map((f) => f.event_id), ...m.episodes.flatMap((e) => e.event_ids), ...m.diary.flatMap((l) => l.event_ids)]);
  const problem = checkLine({ text: a.answer, event_ids: a.event_ids }, new Map([...offered].map((id) => [id, memory.log.get(id)])));
  return problem ? { remembers: false, answer: 'I do not remember.', event_ids: [], withheld: { answer: a.answer, problem } } : a;
}
