// A line is held against what is so before it is said. The Talker is a good talker: it said "I am in my bed" on its way
// to the furnace, and "I will be there at first light" when nobody had decided to go. A second look, by a model that has
// not written the line, names each thing the line claims and the words that show it; code sees to it that the words are there.
const closed = (properties) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
const text = { type: 'string' };
export const CLAIMS_SCHEMA = closed({ claims: { type: 'array', maxItems: 6, items: closed({ claim: text, kind: { type: 'string', enum: ['is', 'does', 'was', 'will', 'other'] }, shown_by: { type: ['string', 'null'] }, holds: { type: 'boolean' } }) } });

/** @param {{name:string, who:string, line:string, known:string}} s */
export function claimMessages(s) {
  return [{ role: 'system', content: `${s.name} is about to say a line to ${s.who}. You check whether the line is true. You do not judge its tone. Everything that is known to be so is given below; what is not there is not known.

List every claim in the line that could be true or false: 
- is: how something is now: where ${s.name} is, what it has, what stands somewhere.
- does: what ${s.name} is doing at this moment. It holds only if it is the very thing told under what it is doing. To mean to do something, or to have it in a plan, is not to be doing it. To be in bed is to be sleeping now; to be somewhere is to be within a few blocks of it.
- was: what happened, or what somebody did or said.
- will: what ${s.name} says it is going to do, agrees to, or says it will not do. It holds only if that is in its plan, among what it is after or has promised, or is decided in the reason why it speaks. What ${s.name} itself said in the chat before proves nothing.
  What it carries is told in full: what is not in that list it does not have. "food 9 of 20" is how full its stomach is, and no thing it carries.
- other: what it says of others or of the world.
Greetings, wishes, jokes, feelings, opinions, questions and requests are no claims: leave them out. Do not split hairs: a number that is rounded or a thing said more loosely holds.
For each: claim, in a few words; kind; shown_by, the words below that show it or show the opposite, copied exactly, at most twelve of them, or null when nothing does; holds, whether it is so. A claim of kind is, does, was or will that nothing shows does not hold.

Answer with JSON only.` },
  { role: 'user', content: `# What is so\n${s.known}\n\n# The line\n${s.line}` }];
}

const words = (s) => String(s).toLowerCase().match(/[a-z0-9-]{2,}/g) ?? [];
/** Whether words said to be copied are there, give or take a few. */
export function isThere(quote, known) { const w = words(quote); if (!w.length) return false; const has = new Set(words(known)); return w.filter((x) => has.has(x)).length / w.length >= 0.7; }

/** What of a checked line does not hold, in words for whoever wrote it, or null. */
export function falseIn(claims, known) {
  const bad = (claims ?? []).filter((c) => c?.claim?.trim() && (!c.holds || (c.kind !== 'other' && !isThere(c.shown_by, known))) && !(c.kind === 'other' && !c.shown_by)); if (!bad.length) return null;
  return `it is not so, or nothing shows it: ${bad.map((c) => `"${c.claim.trim()}"${c.shown_by && !c.holds ? ` (what is so: ${c.shown_by.trim()})` : c.kind === 'will' ? ' (nobody has decided that)' : ''}`).join('; ')}. Say only what is so. What you do not know you can say you do not know, and what is not decided you can leave open`;
}

const PARTING = /\b(good ?night|sleep (well|tight)|rest (well|easy)|sweet dreams|see you( (then|soon|there|inside|at (dawn|first light)|in the morning|tomorrow))?|good ?bye|bye|farewell|take care|light on|until (tomorrow|dawn)|at (dawn|first light)|in the morning|night)\b/gi;
const NODS = /\b(understood|noted|good|fine|ok(ay)?|aye|yes|same|you too|will do|heard|i heard( you)?|deal|agreed|thanks?( you)?|make it count|go on then|and you|to you too|then|now|i will|we (will|skip it))\b/gi;
/** What a line is when nothing is in it but a parting or a nod: 'parting', 'nod', or null. @param {string[]} names who may be named in it */
export function idle(line, names = []) {
  let t = ` ${line} `; for (const n of names.filter(Boolean)) t = t.replace(new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi'), ' '); if (/\?/.test(t)) return null;
  const without = t.replace(PARTING, ' '); const parting = without !== t; const rest = words(without.replace(NODS, ' ')); return rest.length > 2 || /\d/.test(t) ? null : parting ? 'parting' : rest.length ? null : 'nod';
}
