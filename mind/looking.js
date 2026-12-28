// Its own eyes. It lives by lists of blocks, and a list never showed anybody that a wall has a hole in it or that a
// thing is ugly. After a stretch of building, and whenever it wants to, it steps back and looks: a picture from where
// it stands, seen by a model that knows who it is. What it sees is told as plainly as it can be; how it strikes it is
// the character's own, and nobody else's idea of beauty (the build critic, mind/critic.js, is a tool of the tests).
import { readFileSync } from 'node:fs';
import { parseAnswer } from './prompts.js';

const text = { type: 'string' };
export const LOOK_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['sees', 'wrong', 'strikes', 'would_change', 'content'],
  properties: {
    sees: text,
    wrong: { type: 'array', maxItems: 6, items: { type: 'object', additionalProperties: false, required: ['what', 'where'], properties: { what: text, where: text } } },
    strikes: text, would_change: { type: ['string', 'null'] }, content: { type: 'boolean' },
  },
};

/**
 * What it is meant for is left out on purpose: told that a bare room was for sleeping, the model saw a bed in it four times of five.
 * @param {{name:string, sheet:string, facts?:string|null, there?:string|null, from?:any, at?:any}} s @param {Buffer} image
 */
export function lookMessages(s, image) {
  const system = `You are the eyes of ${s.name}, who lives in a Minecraft survival world, and the picture is what ${s.name} sees at this moment. First look, then feel.

sees: what is really there, plainly, in two or three sentences, as somebody would who has never been told what it is meant to be. Say nothing that the picture does not show: what it is meant to be and what one would expect in it is no proof that it is there. Thin brown twigs lying flat on the ground are fallen leaves, which belong to the woods. What lies in the dark or behind a wall is not seen.
wrong: what is broken, open, missing, in the way or left lying about: gaps in a wall or a roof, a doorway with no door in it, blocks that belong to nothing, torn up ground, something standing half in the earth. From the ground a flat roof does not show, so a roof is missing only where the sky is seen through the walls or one looks in from above. where: how to find it, by left and right in the picture, high or low, and by compass where that is plain. [] when there is nothing.
strikes: how it strikes ${s.name}, in ${s.name}'s own voice and in one or two sentences: the shape, the size, the stuff it is made of, how it sits in the land, whether it is good to look at. Judge as ${s.name} would, from who ${s.name} is, and be honest: what is ugly, dull or a mess is called so, and what is good is enjoyed.
would_change: what ${s.name} would do about it, as precisely as the eye can say it, or null.
content: whether ${s.name} would leave it as it is now.
Answer with JSON only.`;
  const words = [`# Who ${s.name} is\n${s.sheet.trim()}`, s.from && s.at ? `# Where ${s.name} stands\nAt ${s.from.x} ${s.from.y} ${s.from.z}, looking at ${s.at.x} ${s.at.y} ${s.at.z}, which is to the ${towards(s.from, s.at)}. That is the middle of the picture; its left side is towards the ${towards({ x: 0, z: 0 }, { x: s.at.z - s.from.z, z: s.from.x - s.at.x })}, its right side towards the ${towards({ x: 0, z: 0 }, { x: s.from.z - s.at.z, z: s.at.x - s.from.x })}.` : null,
    s.facts ? `# How far it is\n${s.facts}` : null, s.there ? `# What is known to stand there, by touch and not by sight\n${s.there}` : null].filter(Boolean).join('\n\n');
  return [{ role: 'system', content: system }, { role: 'user', content: [{ type: 'text', text: words }, { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${image.toString('base64')}` } }] }];
}

/** The way it looks, in words of the compass. */
export function towards(a, b) {
  const dx = b.x - a.x; const dz = b.z - a.z; const big = Math.max(Math.abs(dx), Math.abs(dz)) * 0.4;
  return [dz < -big ? 'north' : dz > big ? 'south' : '', dx > big ? 'east' : dx < -big ? 'west' : ''].filter(Boolean).join('-') || 'middle';
}

/** One look at one picture. */
export async function look(queue, s, file, { eventId = null, maxTokens = 4000 } = {}) {
  const res = await queue.call('eyes', { messages: lookMessages(s, readFileSync(file)), response_format: { type: 'json_schema', json_schema: { name: 'look', strict: true, schema: LOOK_SCHEMA } }, max_tokens: maxTokens, temperature: 0.6 }, { event_id: eventId });
  const a = parseAnswer(res.text); if (!a?.sees) throw new Error('it saw nothing');
  return { sees: String(a.sees), wrong: (Array.isArray(a.wrong) ? a.wrong : []).filter((w) => w?.what).slice(0, 6).map((w) => ({ what: String(w.what), where: String(w.where ?? '') })), strikes: String(a.strikes ?? ''), would_change: a.would_change ? String(a.would_change) : null, content: a.content !== false };
}

const THINGS = { bed: /_bed$/, chest: /chest$|barrel$/, furnace: /furnace$|smoker$/, table: /_table$/ };
/** What it believes it saw and the game does not know of there. @param {string[]} names the furniture that stands there */
export const mistaken = (l, names) => Object.entries(THINGS).filter(([w, re]) => new RegExp(`\\b${w}s?\\b`, 'i').test(`${l.sees} ${l.wrong.map((x) => x.what).join(' ')}`) && !names.some((n) => re.test(n))).map(([w]) => w);

/** In words, for whoever decides. */
export const lookWords = (l) => `It saw: ${l.sees}${l.wrong?.length ? ` What is wrong with it: ${l.wrong.map((w) => `${w.what}${w.where ? ` (${w.where})` : ''}`).join('; ')}.` : ''} How it struck it: "${l.strikes}"${l.would_change ? ` It would change: ${l.would_change}` : ''}${l.content ? '' : ' It is not content with it as it is.'}${l.mistaken?.length ? ` In truth no ${l.mistaken.join(' and no ')} is known there: what looked like one is not.` : ''}`;

/** Looks from before the camera knew every block (it drew dead leaves as white boxes) carry no number and prove nothing. */
export const EYE = 2;

/** What it saw when it last looked at its places, the newest first, one a place. */
export function lately(log, n = 2) {
  const out = [];
  // the eye can be wrong: what is known block by block is surer
  for (const r of log.db.prepare("SELECT mc_day, details FROM events WHERE kind = 'looked_at' ORDER BY id DESC LIMIT 12").all()) { const d = JSON.parse(r.details); if (out.length < n && !out.some((o) => Math.hypot(o.at.x - d.at.x, o.at.z - d.at.z) <= 16)) out.push({ ...d, day: r.mc_day }); }
  return out.map((d) => d.eye !== EYE ? `- its look at what stands around ${d.at.x} ${d.at.y} ${d.at.z} on day ${d.day} was not to be trusted: loose things it believed it saw there may not exist. Only what it perceives block by block counts, until it looks again` : `- when it stepped back and looked at what stands around ${d.at.x} ${d.at.y} ${d.at.z}, on day ${d.day} (by eye, which can be mistaken; what it perceives block by block is surer): ${lookWords(d)}`).join('\n') || null;
}
