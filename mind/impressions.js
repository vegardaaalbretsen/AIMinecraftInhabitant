// First impressions: a small pull towards or away from each thing in the game. It comes from the birth seed and the
// thing itself and from nothing else, so it does not matter when or where it is met, and a copy of the character
// feels the same. No reason is needed, and nobody chose which things are liked: see tools/things.js for the list.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const THINGS = JSON.parse(readFileSync(new URL('./things.json', import.meta.url), 'utf8'));
export const CATEGORIES = ['creature', 'block', 'item', 'landscape', 'weather'];
const SETS = Object.fromEntries(CATEGORIES.map((c) => [c, new Set(THINGS[c])]));
export const NEUTRAL = Object.freeze({ intensity: 1, warmth: 0 });

/** The full name of a thing, such as `creature:cow`, or null when the game has no such thing. */
export function thing(category, name) { return SETS[category]?.has(name) ? `${category}:${name}` : null; }
/** The same for a bare name: a block before an item, as in the game's own list. */
export function thingNamed(name) {
  const [c, n] = String(name).includes(':') ? String(name).split(':') : [null, String(name)];
  if (c) return thing(c, n);
  for (const k of CATEGORIES) if (SETS[k].has(n)) return `${k}:${n}`;
  return null;
}

/** A thing as one would say it: `clear` alone could be anything. */
export function inWords(t) {
  const [c, n] = String(t).split(':'); const name = (n ?? c).replace(/_/g, ' ');
  return c === 'weather' ? (n === 'clear' ? 'clear weather' : name) : c === 'landscape' ? `the ${name} (a kind of landscape)` : name;
}

/** Two numbers from 0 to 1 that depend only on the seed and the name. */
function draw(seed, name) {
  const h = createHash('sha256').update(`${seed}|${name}`).digest();
  return [h.readUIntBE(0, 6) / 2 ** 48, h.readUIntBE(6, 6) / 2 ** 48];
}

/**
 * The pull from -1 (away) to 1 (towards). Most are faint: about half are under 0.05, and one in eight over 0.5.
 * Temperament colours it: `intensity` (0.5 to 1.5) is how strongly the character feels about anything at all, `warmth`
 * (-1 to 1) how readily it takes to what is new. Neither says anything about any one thing.
 */
export function pull(seed, name, { intensity = 1, warmth = 0 } = NEUTRAL) {
  const [strength, side] = draw(seed, name);
  const size = strength ** (5 / intensity);
  return Math.round((side < 0.5 + 0.2 * warmth ? size : -size) * 1000) / 1000 || 0;
}

/** Everything it meets in one perception. */
export function metIn(p) {
  const out = new Set();
  const add = (c, n) => { const t = thing(c, n); if (t) out.add(t); };
  for (const n of [...Object.keys(p?.blocks ?? {}), ...Object.keys(p?.far ?? {})]) add('block', n);
  const thingOrBlock = (n) => { const t = thing('item', n) ?? thing('block', n); if (t) out.add(t); };
  for (const n of Object.keys(p?.inventory ?? {})) thingOrBlock(n);
  for (const e of p?.entities ?? []) { if (String(e.name).startsWith('item:')) thingOrBlock(e.name.slice(5)); else add('creature', e.name); }
  if (p?.biome) add('landscape', p.biome);
  if (p?.raining != null) add('weather', p.thundering ? 'thunder' : p.raining ? 'rain' : 'clear');
  return [...out];
}

/** A temperament within its bounds; anything missing or odd is neutral. */
export function temperOf(t) {
  const within = (v, lo, hi, other) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : other);
  return { intensity: within(t?.intensity, 0.5, 1.5, NEUTRAL.intensity), warmth: within(t?.warmth, -1, 1, NEUTRAL.warmth) };
}

/** The birth seed a character sheet states. */
export function birthSeed(sheet) {
  const m = String(sheet).match(/\*\*Birth seed:\*\*\s*(\d+)/);
  if (!m) throw new Error('The character sheet has no birth seed');
  return Number(m[1]);
}
