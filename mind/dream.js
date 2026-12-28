// The dream: the one thing a life is about. It is chosen by the character itself, by the same part that chooses its
// goals (the Director), out of its nature and what it has lived through, and it is hard to change: it is only asked
// about again after something large. Goals come and go beneath it.
//
// Rule 1: nothing here says what to dream of, and no example is given. Rule 5: whether it has come true, the game shows.
import { checkFinish, cleanFinish, evaluateFinish, OF_A_DESIGN } from './finish.js';
import { FINISH_SCHEMA, finishVocabulary, formatDeaths, formatTastes, worldFacts } from './prompts.js';

const FIRST_AFTER = 1; // days lived before it is asked for the first time: a dream needs something to grow from
const REST = 4;        // days a dream is left alone after it was thought about
const MAX_SIGNS = 6;
const closed = (properties) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
const text = { type: 'string' };

export const DREAM_SCHEMA = closed({
  considered: { type: 'array', items: text },
  keep_dream: { type: 'boolean' }, what_changed: { type: ['string', 'null'] },
  grows_from: text, dream: text, other_life: text,
  shows: { type: 'array', items: closed({ what: text, finish: FINISH_SCHEMA }) },
});

/**
 * Why the dream should be thought about now, or null.
 * @param {any} log @param {any} dream the one it has @param {number|null} day
 */
export function dreamDue(log, dream, day) {
  if (day == null) return null;
  if (!dream) {
    const born = log.db.prepare('SELECT MIN(mc_day) d FROM events WHERE mc_day IS NOT NULL').get()?.d;
    return born != null && day - born >= FIRST_AFTER ? { why: 'it has a first day of life behind it, and has never asked itself what its life is to be about', cause: null } : null;
  }
  const last = log.db.prepare("SELECT id, mc_day, kind FROM events WHERE kind IN ('dream_set', 'dream_kept') ORDER BY id DESC LIMIT 1").get();
  const true_ = log.db.prepare("SELECT id FROM events WHERE kind = 'dream_reached' AND id > ? ORDER BY id DESC LIMIT 1").get(last?.id ?? 0);
  if (true_) return { why: 'what it dreamt of has come true: the game shows it', cause: true_.id };
  if (last?.mc_day != null && day - last.mc_day < REST) return null;
  const big = log.db.prepare(`SELECT id, kind, details FROM events WHERE id > ? AND ((kind = 'death' AND json_extract(details, '$.message') IS NOT NULL) OR kind IN ('chapter_written', 'own_work_lost')
    OR (kind = 'goal_finished' AND EXISTS (SELECT 1 FROM events g WHERE g.id = json_extract(events.details, '$.goal_id') AND json_extract(g.details, '$.lasts') = 'weeks'))) ORDER BY id DESC LIMIT 1`).get(last?.id ?? 0);
  if (!big) return null;
  const d = JSON.parse(big.details);
  return { cause: big.id, why: { death: `it died (${d.message})`, chapter_written: 'a stretch of its life has ended, and it has looked back on it', own_work_lost: `it lost something it had built itself: ${d.what}`, goal_finished: `it reached something it had worked for a long time: ${d.goal}` }[big.kind] };
}

/** @param {any} s what the Director is told, with `facts`: its life so far, counted, and `dream`: the one it has */
export function dreamMessages(s) {
  const n = s.name;
  const system = `You are the part of ${n} that knows what ${n}'s life is about. ${n} lives in a Minecraft survival world as an ordinary player, with no commands and no help. You are asked rarely, and there is no hurry.

A dream is not a task. It is the one thing ${n} would look back on at the very end and say: that was my life. It is so large that it takes a hundred days or more, that most of the days between are spent on it in one way or another, and that nobody who knew only its beginning would believe the end. Everything the game allows a player is possible, anywhere in its three worlds. It need not be useful, sensible, safe or finished by anybody before.

It comes out of ${n} and nothing else: its nature, what it is proud and ashamed of, what it loves and fears, what has happened to it. Mending what is wrong today is not a dream; having what everybody needs is not one either. Do not answer with what players usually do. Someone else with the same tools in the same place would dream of something else, and whoever knows ${n} would recognise it at once.

How the world works: ${worldFacts(n)}

Answer in this order:
- considered: four or five dreams ${n} could have, each in one sentence, as unlike each other as they can be, each growing from a different line of what is told below.${s.dream ? ' The one it has is among them.' : ''}
- keep_dream and what_changed: ${s.dream ? `${n} has a dream. A dream is not given up because it is far away, because a day went badly or because it could be put in better words. keep_dream is false only when what happened has made ${n} somebody who no longer wants it, or when it has come true; then what_changed says what that was. Otherwise keep_dream is true, what_changed null, and the dream is repeated as it is.` : 'there is none yet, so keep_dream is false and what_changed null.'}
- grows_from: what in ${n} and in its life this comes from. Only what is told below: never claim a liking, a memory or an event that is not there.
- dream: the dream itself, in ${n}'s own words, in one or two sentences that somebody could see before their eyes: what is there in the end that is not there now, how large, and what makes it ${n}'s own.
- other_life: how ${n} would live once it has come true, and what has to become different in how ${n} lives now for it to happen at all.
- shows: one to ${MAX_SIGNS} things that would be so in the game when it has come true, all of them together, none of them so now. The last and largest of it has to be among them, and in the full number it takes: when all of these are so, nothing of the dream may still be missing. what: the thing in words. finish: a test the game can answer:
${finishVocabulary()}
  built, stands, site_ready and materials_ready belong to a single design and cannot be used here. Set every field the kind does not use to null. Use exact Minecraft names without the "minecraft:" prefix, and only places told below.

Answer with JSON only.`;
  const user = `# Who ${n} is
${s.sheet.trim()}
${s.self ? `\n# What ${n} has found out about itself\n${s.self}\n` : ''}
# How ${n} feels about things it has met
${formatTastes(s.tastes)}

# Its life so far, counted
${s.facts}
${s.lessons?.length ? `\n# What life has taught ${n}, as it wrote it down itself\n${s.lessons.map((l) => `- day ${l.mc_day}: ${l.text}`).join('\n')}\n` : ''}${s.memories?.length ? `\n# What ${n} remembers\n${s.memories.map((m) => `- day ${m.mc_day}: ${m.text}`).join('\n')}\n` : ''}${s.diary ? `\n# Its last diary entry\n${s.diary}\n` : ''}${s.buildings ? `\n# What it has built so far, and what came of it\n${s.buildings}\n` : ''}
# Where ${n} died before
${formatDeaths(s.deaths)}

# What it wants at the moment, the open goals (smaller things; the dream need not grow from them)
${s.goals}

# The dream it has
${s.dream ? `${s.dream.dream}\nIt grew from this: ${s.dream.grows_from}\nIt has had it since day ${s.dream.since_day ?? '?'}.` : 'None yet.'}

# Why you are asked now
${s.trigger}`;
  return [{ role: 'system', content: system }, { role: 'user', content: user }];
}

/** What is wrong with an answer, or null. */
export function checkDream(a, before, p, known) {
  if (a?.keep_dream) return before ? null : 'keep_dream is true, but there is no dream yet';
  if (!a?.dream?.trim() || !a.grows_from?.trim()) return 'dream or grows_from is empty';
  if (before && !a.what_changed?.trim()) return 'the dream is given up, but what_changed does not say what happened';
  if (!Array.isArray(a.shows) || !a.shows.length || a.shows.length > MAX_SIGNS) return `shows needs one to ${MAX_SIGNS} things`;
  for (const [i, s] of a.shows.entries()) {
    const bad = checkFinish(s?.finish) ?? (OF_A_DESIGN.includes(s.finish.kind) ? `${s.finish.kind} belongs to a single design and cannot be used` : null);
    if (bad) return `shows ${i + 1}: ${bad}`;
  }
  if (cameTrue({ shows: a.shows.map((s) => ({ ...s, finish: cleanFinish(s.finish) })) }, p, known)) return 'everything in shows is so already today: a dream is far away';
  return null;
}

export const dreamFrom = (a, day) => ({ dream: a.dream.trim(), grows_from: a.grows_from.trim(), other_life: String(a.other_life ?? '').trim(), considered: a.considered ?? [], what_changed: a.what_changed?.trim() || null, shows: a.shows.map((s) => ({ what: String(s.what).trim(), finish: cleanFinish(s.finish) })), since_day: day });

/** Whether the game shows all of it. */
export const cameTrue = (d, p, known) => !!d?.shows?.length && d.shows.every((s) => evaluateFinish(s.finish, p, known).done);

/** The dream as the other parts read it. */
export const describeDream = (d, p, known) => (d ? `${d.dream}\nIt grew from this: ${d.grows_from}${d.other_life ? `\nWhat it means for how it lives: ${d.other_life}` : ''}${d.since_day == null ? '' : `\nIt has had this dream since day ${d.since_day}.`}${p ? `\nWhat will show it: ${d.shows.map((s) => `${s.what} (now: ${evaluateFinish(s.finish, p, known).evidence})`).join('; ')}` : ''}` : null);
