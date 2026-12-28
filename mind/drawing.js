// The drawing table. What is to be built is thought out here, apart from the plan: wished for, drawn, looked at, and
// changed until it is what was wished. Before this a whole building was written down blind, as one line of text inside
// the answer that held the plan: nobody ever saw what they had drawn (one had a window where its door was), a slip in
// the plan threw the drawing away, and the easy way out was a small box.
//
// It is the Strategist's own hand, not another will: it draws the wish it is given. Nothing here says what is beautiful,
// how large a thing should be or what to build (rule 1); it is only told what cannot be built, and what the picture shows.
import { SIZES } from './plan.js';
import { knowsWords } from './craft.js';

const closed = (properties) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
const text = { type: 'string' };
/** `change` is the design itself and not a text that holds one: a quotation mark too few cost whole drawings. */
export const DRAWING_SCHEMA = closed({ ideas: { type: 'array', items: text }, seen: text, anew: { type: 'boolean' }, change: { type: 'object' }, more: { type: 'array', items: { type: 'object' } }, done: { type: 'boolean' } });
export const SHEETS = 8; // times it can look at it before it has to be content

const plainObject = (v) => v && typeof v === 'object' && !Array.isArray(v);
const KINDS = ['building', 'path', 'wall', 'fence', 'bridge', 'garden', 'room_underground'];
/** The parts of a design, also when they came wrapped as {building: {...}}, the way the format itself is headed. */
const unwrap = (c) => { if (!plainObject(c)) return {}; const k = KINDS.find((n) => plainObject(c[n])); if (!k) return plainObject(c.design) ? unwrap(c.design) : c; const { [k]: inner, ...rest } = c; return { kind: k, ...rest, ...inner }; };

/** What lies on the table after an answer: only what it names is changed, null takes a part away. */
export function putDown(design, a) {
  const next = a.anew ? {} : { ...(design ?? {}) }; const c = { ...(plainObject(a.change) ? a.change : {}) };
  // a patch beside a dwelling, put down under its own name, is a second thing: once it made the whole drawing a patch
  if (next.kind || c.kind || c.footprint) for (const k of KINDS) if (plainObject(c[k]) && k !== (next.kind ?? c.kind)) delete c[k];
  if (next.kind && KINDS.includes(c.kind) && c.kind !== next.kind) delete c.kind;
  for (const [k, v] of Object.entries(unwrap(c))) if (v === null) delete next[k]; else next[k] = v;
  if (Array.isArray(a.more) && a.more.length) next.details = [...(Array.isArray(next.details) ? next.details : []), ...a.more.filter((x) => plainObject(x) && !KINDS.includes(x.kind))];
  return next;
}

/** The other works an answer puts beside the one on the table: each needs a drawing of its own. */
export function besides(design, a) {
  const kind = a.anew ? a.change?.kind : design?.kind ?? a.change?.kind; const c = plainObject(a.change) ? a.change : {}; if (!kind && !c.footprint) return [];
  return [...new Set([...KINDS.filter((k) => plainObject(c[k])), ...(Array.isArray(a.more) ? a.more : []).map((x) => x?.kind)])].filter((k) => KINDS.includes(k) && k !== kind);
}

/** A drawing that was turned into a patch by that fault, as it was meant. */
export function mended(d) {
  if (d?.kind !== 'garden' || !(d.floors && d.wall_height && d.roof && d.materials)) return d;
  const { border, gate, soil, plants, ...rest } = d; return { ...rest, kind: 'building' };
}

/**
 * @param {any} s name, sheet, wish, goal, dream, format, knows, tastes, stores, place, buildings
 * @param {{design:any, picture:string|null, problem:string|null, notes:string[], sheet:number}} t what lies on the table
 */
export function drawingMessages(s, t) {
  const system = `You are the hand of ${s.name} that draws what ${s.name} is going to build in a Minecraft world. You sit at a table with paper. You put something down, you are shown what it looks like, and you change it, as often as you like up to ${SHEETS} times. Nothing is built before you are content, and a line on paper costs nothing.

Draw what ${s.name} wishes for, told below, and nothing smaller or plainer than that only because it is less to draw. Begin from the life that is to go on in it: who is there, what they do, what has to stand where, how one walks from the one to the other; then the rooms, then the outline round them, then how it rises, then its face. Work from the whole to the small: first the large shape, and when that is right the parts that give it its looks. It can be built over many days, one part after the other.

${SIZES}

Answer with JSON only, in this order:
- ideas: on the first sheet, three ways it could be, as unlike each other as they can be, a line for each, and then a line saying which one it will be, or what of each, and why that one is ${s.name}'s. Later [].
- seen: what you see in the picture below, also when something does not work yet, for it often shows why: as ${s.name} walking up to it, going in and living there: what is as it was wished, and what is not. Look at the shape as a whole, at each side, and at the room to move. While there is no picture, an empty text.
- anew: true to clear the table and begin again.
- change: the parts of the design to put down now, under their names in the format, each one whole: a list named here takes the place of the old list. What is not named stays as it is; null takes a part away. The first time it is the whole design, kind included: {"kind": "building", "footprint": ...}. {} when nothing is to be changed.
- more: details to put on top of those that are there already, without writing the old ones again. Otherwise [].
- done: true only when the picture below is what ${s.name} wants, with nothing left to change; then change is {} and more is [].

# How a design is written
${s.format}`;
  const user = `# Who ${s.name} is
${s.sheet.trim()}

${s.dream ? `# The dream of ${s.name}'s life\n${s.dream}\n\n` : ''}${knowsWords(s)}${s.tastes?.length ? `# How ${s.name} feels about things it has met\n${s.tastes.map((x) => `- ${x.text ?? x}`).join('\n')}\n\n` : ''}# What it is for
${s.goal}

# How ${s.name} wishes it to be
${s.wish}

# Where it will stand
${s.place}
${s.buildings ? `\n# What ${s.name} has built before, and what came of it\n${s.buildings}\n` : ''}
# What it has, and what lies in chests (more can be fetched)
${s.stores}

# On the table${t.sheet > 1 ? `, sheet ${t.sheet} of ${SHEETS}` : ''}
${t.design && Object.keys(t.design).length ? JSON.stringify(t.design) : 'The paper is empty.'}
${t.notes.length ? `\nWhat you thought at the sheets before this one:\n${t.notes.map((n) => `- ${n}`).join('\n')}\n` : ''}${t.problem ? `\n# What does not work yet\n${t.problem}\nChange what this is about, and leave the rest as it is.\n` : ''}${t.picture ? `\n# How it looks\n${t.picture}\n` : ''}`;
  return [{ role: 'system', content: system }, { role: 'user', content: user }];
}

/**
 * Draws until it is content. The last drawing that could be built is the result when it runs out of paper.
 * @param {{s:any, old?:any, ask:(messages:any[])=>Promise<any>, look:(design:any)=>Promise<{questions?:string[], picture?:string, shut?:boolean}>, onSheet?:(n:number, a:any, r:any)=>void}} o
 *   ask gives the answer as an object, or throws SyntaxError; look is the body's: what cannot be built, or the picture
 * @returns {Promise<{design:any, sheets:number, ideas:string[], seen:string}|null>}
 */
export async function draw({ s, old = null, ask, look, onSheet = () => {} }) {
  let design = old; let good = null; let ideas = []; let seen = ''; const notes = [];
  const shutIn = 'Nobody can get into it from outside: something stands in or before the door, or the door leads nowhere.';
  let shown = null; let picture = null; let problem = null; // shown: what the picture on the table is of
  if (old) { const r = await look(old); picture = r.picture ?? null; problem = r.questions?.length ? r.questions.join('\n') : r.shut ? shutIn : null; shown = problem ? null : JSON.stringify(old); }
  for (let sheet = 1; sheet <= SHEETS; sheet++) {
    let a; try { a = await ask(drawingMessages(s, { design, picture, problem, notes, sheet })); if (!plainObject(a)) throw new SyntaxError('no answer'); } catch (e) { if (!(e instanceof SyntaxError)) throw e; problem = `The last answer could not be read (${e.message}), so nothing on the table was changed.`; onSheet(sheet, null, { questions: [problem] }); continue; }
    if (a.ideas?.length) ideas = a.ideas; if (a.seen?.trim()) { seen = a.seen.trim(); notes.push(seen.slice(0, 400)); }
    const more = besides(design, a); if (more.length) notes.push(`(One sheet holds one work. Left off this one: ${more.join(', ')}. Each can be drawn by itself afterwards, in a plan of its own.)`);
    const next = putDown(design, a); const same = JSON.stringify(next) === shown;
    if (same && good && a.done) return { design: next, sheets: sheet, ideas, seen };
    if (same && a.done && !good && old && !problem) return { design: next, sheets: sheet, ideas, seen };
    design = next;
    const r = await look(design); onSheet(sheet, a, r);
    if (r.questions?.length) { problem = [...new Set(r.questions)].map((q) => `- ${q}`).join('\n'); picture = r.picture ?? null; shown = null; continue; }
    picture = r.picture ?? null; shown = JSON.stringify(design);
    problem = r.shut ? shutIn : null;
    if (!r.shut) good = design; else shown = null;
  }
  return good ? { design: good, sheets: SHEETS, ideas, seen } : null;
}
