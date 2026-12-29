// What everybody who lives here knows how to do without thinking: to get hold of a thing. One had to be told by its own
// mind to take six planks, to make sticks of two, to walk to the chest, and a third of those steps failed: a life went by in
// them. What is wanted, how much and what for is the mind's; how one comes by it is known.
//
// Fair play: only what it has seen, what lies in its own chests, and what its tools can break. A mine is dug on only where
// it has been told of one; it never opens the ground by itself, and takes nothing out of anybody else's chest.
import { inv, near, isNight } from './helpers.js';
import { perceive } from './perceive.js';
import * as skills from '../src/agent/library/skills.js';
import * as mc from '../src/utils/mcdata.js';
import { isTrunk } from './tree.js';
import { seenAnimals } from './animals.js';
import { WAYS } from './search.js';

export const SMELTS = { iron_ingot: 'raw_iron', copper_ingot: 'raw_copper', gold_ingot: 'raw_gold', glass: 'sand', stone: 'cobblestone', smooth_stone: 'stone', deepslate: 'cobbled_deepslate', brick: 'clay_ball', terracotta: 'clay', smooth_sandstone: 'sandstone', cracked_stone_bricks: 'stone_bricks', green_dye: 'cactus', cooked_beef: 'beef', cooked_porkchop: 'porkchop', cooked_mutton: 'mutton', cooked_chicken: 'chicken', cooked_rabbit: 'rabbit', cooked_salmon: 'salmon', cooked_cod: 'cod', baked_potato: 'potato' };
const FROM_ANIMAL = { beef: ['cow', 2], leather: ['cow', 1], porkchop: ['pig', 2], mutton: ['sheep', 1.5], chicken: ['chicken', 1], feather: ['chicken', 1], rabbit: ['rabbit', 1] };
const FROM_BLOCK = { wheat_seeds: ['short_grass', 'tall_grass'], flint: ['gravel'], clay_ball: ['clay'], cobblestone: ['stone', 'cobblestone'], cobbled_deepslate: ['deepslate'], dirt: ['dirt', 'grass_block'], string: ['cobweb'], stick: [], bowl: [] };
const ORE = { raw_iron: 'iron_ore', raw_copper: 'copper_ore', raw_gold: 'gold_ore', coal: 'coal_ore', redstone: 'redstone_ore', lapis_lazuli: 'lapis_ore', emerald: 'emerald_ore', diamond: 'diamond_ore' };
const ROCK = /^(cobblestone|cobbled_deepslate|stone)$/;
const FED = ['cooked_beef', 'cooked_porkchop', 'cooked_mutton', 'cooked_chicken', 'cooked_salmon', 'cooked_cod', 'bread', 'baked_potato', 'cooked_rabbit'];
const TIERS = ['wooden', 'stone', 'copper', 'iron', 'golden', 'diamond', 'netherite'];
const woolly = (n) => /_wool$/.test(n);


/** The blocks that give an item, the plainest first. @param {any} registry */
const GIVE = new Map(); // the same answer every time
export function givers(registry, item) { if (!GIVE.has(item)) GIVE.set(item, lookUp(registry, item)); return GIVE.get(item); }
function lookUp(registry, item) {
  if (FROM_BLOCK[item]) return FROM_BLOCK[item]; if (ORE[item]) return [ORE[item], `deepslate_${ORE[item]}`]; const out = [];
  for (const b of Object.values(registry.blocksByName)) if ((b.drops ?? []).some((d) => registry.items[typeof d === 'number' ? d : (d.drop?.id ?? d.drop)]?.name === item) && !/leaves|infested|_bed$|potted/.test(b.name)) out.push(b.name);
  return out.sort((a, b) => (b === item) - (a === item)).slice(0, 6);
}

/**
 * Which recipe comes cheapest with what there is: what has to be got from nothing weighs most.
 * @param {(n:string)=>any[]|null} recipes @param {(n:string)=>number} owned @param {(n:string)=>number} price how hard a thing is to come by without a recipe
 */
export function cheapest(recipes, owned, price, item, depth = 0, seen = new Set(), known = new Map()) {
  if (depth > 4 || seen.has(item)) return { cost: Infinity, recipe: null }; const at = `${item} ${depth}`; if (known.has(at)) return known.get(at); const next = new Set(seen).add(item); let best = { cost: Infinity, recipe: null };
  for (const r of recipes(item) ?? []) {
    // a packed block is made of the very thing: taken apart it is a way only for whoever has one
    if (Object.keys(r[0]).some((k) => owned(k) < r[0][k] && recipes(k)?.length && recipes(k).every((q) => q[0][item]))) continue;
    const made = Math.max(1, r[1].craftedCount); let cost = 0.2;
    for (const [k, n] of Object.entries(r[0])) { const lack = Math.max(0, n - owned(k)); if (lack) cost += lack * Math.min(price(k), cheapest(recipes, owned, price, k, depth + 1, next, known).cost + 0.1); if (cost / made >= best.cost) break; }
    if (cost / made < best.cost) best = { cost: cost / made, recipe: r };
  }
  known.set(at, best); return best;
}

/** The ways there are to come by a thing. Which of them it is willing to go, and how far, is said by whoever wants it. */
export const WAYS_TO = ['chests', 'craft', 'smelt', 'gather', 'mine', 'hunt', 'fish', 'search'];

/** One errand: everything it does is done by the skills there are, and told step by step. */
export class Errand {
  constructor(bot, { SKILLS, stores = [], mine = null, minutes = 10, ways = WAYS_TO, within = null, recipes = (n) => mc.getItemCraftingRecipes(n) }) { Object.assign(this, { bot, SKILLS, mine, within, recipes }); this.ways = new Set(ways); this.from = bot.entity.position.clone(); if (within) stores = stores.filter((s) => this.reach(s)); this.stores = stores.map((s) => ({ ...s, contents: { ...s.contents } })); this.until = Date.now() + minutes * 60_000; this.began = Date.now(); this.told = []; this.lack = new Map(); this.looked = 0; this.busy = new Set(); this.making = false; }
  get over() { return !!this.bot.interrupt_code || Date.now() > this.until; }
  /** Whether a place is no further from where it set out than it was willing to go. */
  reach(p) { return !this.within || Math.hypot(p.x - this.from.x, p.z - this.from.z) <= this.within; }
  has(n) { return inv(this.bot)[n] ?? 0; }
  stored(n) { return this.stores.reduce((s, c) => s + (c.contents[n] ?? 0), 0); }
  owned = (n) => this.has(n) + this.stored(n);
  why(item, words) { if (!this.lack.has(item)) this.lack.set(item, words); return false; }

  /** One skill, as part of this errand. The game says whether it worked. */
  async do(name, args) {
    const s = this.SKILLS[name]; if (this.over) return { ok: false, why: 'the time was up' }; let miss; try { miss = s.needs(this.bot, args); } catch (e) { miss = [e.message]; } if (miss.length) return { ok: false, why: miss.join(', ') };
    const before = inv(this.bot); let out; let why = null; const mark = this.bot.output?.length ?? 0; const limit = setTimeout(() => { try { this.bot.pathfinder.stop(); } catch { /* not walking */ } }, s.timeout_s * 1000);
    const still = /^(craft|smelt|take|shear|fish|build)$/.test(name); if (still) this.bot.modes?.pause?.('unstuck'); // standing at a bench is not being stuck
    try { out = await s.run(this.bot, args); } catch (e) { why = e.message; } finally { clearTimeout(limit); if (still) this.bot.modes?.unpause?.('unstuck'); }
    let ok = false; try { ok = !!s.done(this.bot, args, before); } catch { /* not so */ } const after = inv(this.bot); const got = Object.fromEntries(Object.entries(after).filter(([k, n]) => n > (before[k] ?? 0)).map(([k, n]) => [k, n - (before[k] ?? 0)]));
    return { ok, why: why ?? out?.told ?? String(this.bot.output ?? '').slice(mark).trim().slice(-160), out, got };
  }

  /** How hard something is to come by when it is not made of anything. */
  price = (item) => { if (!this.prices || Date.now() - this.prices.at > 5000) this.prices = { at: Date.now(), of: new Map(), seen: new Set(Object.keys(perceive(this.bot, () => false).blocks ?? {})) }; const m = this.prices.of; if (!m.has(item)) m.set(item, this.#price(item)); return m.get(item); };
  #price(item) {
    if (this.owned(item) > 0) return 0.1; const seen = (names) => names.some((n) => this.prices.seen.has(n)); // one look for all of them: a look for each took half a minute, and the game threw it out
    if (FROM_ANIMAL[item]) return seenAnimals(this.bot, FROM_ANIMAL[item][0]).length ? 3 : 12; if (woolly(item)) return item === 'white_wool' ? 10 : 25;
    if (SMELTS[item]) return 1 + this.price(SMELTS[item]); if (isTrunk(item)) return seen([item]) ? 2 : item === 'oak_log' ? 8 : 9; if (ROCK.test(item)) return seen(['stone', item]) ? 1 : 3;
    const g = givers(this.bot.registry, item); if (!g.length) return 60; return seen(g) ? (ORE[item] ? 4 : 1.5) : ORE[item] ? 25 : 15;
  }

  /** Until it carries n of an item, or cannot get further. */
  async get(item, n, depth = 0) {
    if (this.has(item) >= n) return true; if (depth > 7 || this.busy.has(item)) return false; this.busy.add(item);
    try {
      for (let round = 0; round < 6 && !this.over && this.has(item) < n; round++) {
        const had = this.has(item); if (this.bot.inventory.emptySlotCount() < 2 && !this.has(item)) return this.why(item, 'its pockets are full');
        if (await this.#fromStore(item, n)) break; if (this.has(item) > had && round < 5) continue;
        await this.#make(item, n - this.has(item), depth); if (this.has(item) <= had) break;
      }
      const ok = this.has(item) >= n; if (ok) this.lack.delete(item); else if (!this.over) this.why(item, 'no way to it that it knows of'); return ok;
    } finally { this.busy.delete(item); }
  }

  async #fromStore(item, n) {
    if (!this.ways.has('chests')) return this.has(item) >= n;
    const me = this.bot.entity.position; const l = this.stores.filter((s) => s.contents[item] > 0).sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z));
    for (const s of l) {
      if (this.over || this.has(item) >= n) break; const want = Math.min(s.contents[item], n - this.has(item)); const had = this.has(item);
      if (Math.hypot(s.x - me.x, s.z - me.z) > 24) await skills.goToPosition(this.bot, s.x, s.y, s.z, 3);
      await this.do('take', { item, count: want, x: s.x, y: s.y, z: s.z }); const got = this.has(item) - had; if (got > 0) { this.told.push(`took ${got} ${item} out of the chest at ${s.x} ${s.y} ${s.z}`); s.contents[item] -= got; } else s.contents[item] = 0;
    }
    return this.has(item) >= n;
  }

  async #make(item, n, depth) {
    this.prices = null; const recipe = cheapest(this.recipes, this.owned, this.price, item); const raw = this.price(item);
    if (SMELTS[item] && raw <= recipe.cost) return this.#smelt(item, n, depth); if (recipe.recipe && recipe.cost < raw && (this.ways.has('craft') || !givers(this.bot.registry, item).length)) return this.#craft(item, n, recipe.recipe, depth); return this.#gather(item, n, depth);
  }

  async #craft(item, n, recipe, depth) {
    if (!this.ways.has('craft')) return this.why(item, 'it was not to craft for it');
    const times = Math.ceil(n / Math.max(1, recipe[1].craftedCount)); const parts = Object.entries(recipe[0]);
    for (let i = 0; i < 3; i++) { for (const [k, c] of parts) if (!(await this.get(k, c * times, depth + 1))) { if (this.has(k) < c) return this.why(item, `it lacks ${c * times - this.has(k)} ${k}`); } if (parts.every(([k, c]) => this.has(k) >= c * times) || this.over) break; } // getting one part may have used up another
    const can = Math.min(times, ...parts.map(([k, c]) => Math.floor(this.has(k) / c))); if (can < 1) return false;
    if (!this.bot.recipesFor(mc.getItemId(item), null, 1, null).length && !this.has('crafting_table') && !near(this.bot, 'crafting_table', 16) && item !== 'crafting_table') { await this.get('crafting_table', 1, depth + 1); for (const [k, c] of parts) if (this.has(k) < c * can) await this.get(k, c * can, depth + 1); }
    const r = await this.do('craft', { item, count: can * Math.max(1, recipe[1].craftedCount) }); if (r.ok) this.told.push(`made ${r.got?.[item] ?? 1} ${item}`); else this.why(item, r.why); return r.ok;
  }

  async #smelt(item, n, depth) {
    if (!this.ways.has('smelt')) return this.why(item, 'it was not to smelt for it');
    const from = SMELTS[item]; let todo = Math.min(64, n); if (!(await this.get(from, todo, depth + 1))) todo = Math.min(todo, this.has(from)); if (!todo) return this.why(item, `it has no ${from}`);
    const fuel = Math.ceil(todo / 8); if (this.has('coal') + this.has('charcoal') < fuel && !(await this.#fromStore('coal', fuel)) && !(await this.#fromStore('charcoal', fuel))) { const planks = Object.keys(inv(this.bot)).filter((k) => /_planks$/.test(k)).reduce((s, k) => s + this.has(k), 0); if (planks * 1.5 < todo) { if (near(this.bot, 'coal_ore', 32)) await this.get('coal', fuel, depth + 1); else await this.get('oak_planks', Math.ceil(todo / 1.5), depth + 1); } }
    if (!this.has('furnace') && !near(this.bot, 'furnace', 16)) { const home = this.stores[0]; if (home && Math.hypot(home.x - this.bot.entity.position.x, home.z - this.bot.entity.position.z) < 64) await skills.goToPosition(this.bot, home.x, home.y, home.z, 3); if (!near(this.bot, 'furnace', 16)) await this.get('furnace', 1, depth + 1); }
    const r = await this.do('smelt', { item: from, count: Math.min(todo, this.has(from)) }); if (r.ok) this.told.push(`smelted ${r.got?.[item] ?? todo} ${item}`); else this.why(item, r.why); return r.ok;
  }

  /** A tool good enough for a block, the plainest that will do. */
  async #tool(block, depth) {
    const b = this.bot.registry.blocksByName[block]; const ok = b?.harvestTools ? Object.keys(b.harvestTools).map((id) => this.bot.registry.items[id]?.name).filter(Boolean) : null; const kind = ok ? ok[0].replace(/^[a-z]+_/, '') : /_log$/.test(block) ? 'axe' : /^(dirt|grass_block|sand|red_sand|gravel|clay)$/.test(block) ? 'shovel' : null; if (!kind) return true;
    const good = ok ?? TIERS.map((t) => `${t}_${kind}`); if (good.some((t) => this.has(t))) return true; if (!ok && this.making) return true; /* an axe is not made to fell the tree for the axe */ for (const t of good) if (this.stored(t) && await this.#fromStore(t, 1)) return true;
    if (!ok && !this.owned('stick') && !Object.keys(inv(this.bot)).some((k) => /_planks$|_log$/.test(k))) return true; // the first tree is felled by hand
    const make = (this.owned('cobblestone') >= 3 && good.includes(`stone_${kind}`) ? [`stone_${kind}`] : []).concat(good.filter((t) => /^(wooden|stone|iron)_/.test(t)));
    const busy = this.busy; this.busy = new Set([block]); const making = this.making; this.making = true; // making a tool is an errand of its own, with the same planks and sticks
    try { for (const t of make.slice(0, 3)) if (await this.get(t, 1, depth + 1)) return true; return !ok; } finally { this.busy = busy; this.making = making; }
  }

  async #look(what, near_ = []) {
    if (!this.ways.has('search')) return null; const far = Math.min(120, this.within ?? 120);
    const dirs = Object.keys(WAYS); const first = near_.length ? 0 : Math.floor(((Math.atan2(this.bot.entity.position.z, this.bot.entity.position.x) / Math.PI) + 1) * 4);
    for (let i = 0; i < 3 && this.looked < 5 && !this.over; i++) { this.looked++; const r = await this.do('search', { what, direction: dirs[(first + i * 3) % 8], distance: far }); if (r.ok) return r.out?.found ?? null; if (r.out?.ended === 'it got dark') break; }
    return null;
  }

  async #gather(item, n, depth) {
    if (woolly(item) || FROM_ANIMAL[item]) return this.#animal(item, n);
    if (!this.ways.has('gather') && !(ROCK.test(item) && this.ways.has('mine'))) return this.why(item, 'it has none, and was not to go out and gather it');
    const wood = isTrunk(item); const from = givers(this.bot.registry, item); if (!from.length) return this.why(item, 'nothing it knows of gives that');
    if (!(await this.#tool(from[0], depth))) return this.why(item, `it has no tool that takes ${from[0]}`);
    let block = from.find((b) => near(this.bot, b, 48)); if (ROCK.test(item) && this.mine && this.ways.has('mine') && this.reach(this.mine)) block = null; // stone comes out of the mine, not out of the hillside
    if (!block && ROCK.test(item)) return this.#mine(item, n);
    if (!block) { if (ORE[item]) return this.why(item, 'none in sight: ore lies deep and is found by digging'); if (!(await this.#look(wood ? item : from[0]))) return this.why(item, `it looked round about and saw no ${from[0]}`); block = from.find((b) => near(this.bot, b, 64)); if (!block) return false; }
    const had = this.has(item); const r = await this.do('collect', { block, count: n }); const got = this.has(item) - had; if (got > 0) this.told.push(`gathered ${got} ${item}`); else this.why(item, r.why); return got > 0;
  }

  async #mine(item, n) {
    const m = this.ways.has('mine') && this.mine && this.reach(this.mine) ? this.mine : null; if (!m) return this.why(item, 'no stone in sight that it could break and no mine it knows of: dig_way begins one'); const had = this.has(item);
    await skills.goToPosition(this.bot, m.x, m.y, m.z, 1);
    for (const direction of ['east', 'south', 'west', 'north']) { const left = n - (this.has(item) - had); if (left <= 0 || this.over) break; await this.do('dig_way', { direction, slope: 'level', length: Math.min(60, Math.ceil(left / 2) + 2), item, count: left }); }
    const got = this.has(item) - had; if (got > 0) this.told.push(`mined ${got} ${item} in the mine at ${m.x} ${m.y} ${m.z}`); else this.why(item, 'it got no further in the mine'); return got > 0;
  }

  async #animal(item, n) {
    if (!this.ways.has('hunt')) return this.why(item, 'it has none, and was not to go after an animal for it');
    const [kind, each] = FROM_ANIMAL[item] ?? ['sheep', 1]; const had = this.has(item); if (!seenAnimals(this.bot, kind).length && !(await this.#look(kind))) return this.why(item, `it looked round about and saw no ${kind}`);
    if (woolly(item) && this.has('shears')) for (let i = 0; i < n && this.has(item) - had < n && !this.over; i++) { if (!(await this.do('shear', {})).ok) break; }
    if (this.has(item) - had < n) await this.do('hunt', { animal: kind, count: Math.min(12, Math.ceil((n - (this.has(item) - had)) / each)) });
    const got = this.has(item) - had; if (got > 0) this.told.push(`got ${got} ${item} from ${kind}`); return got > 0;
  }

  /** Meals: whatever fills and is nearest. */
  async food(n) {
    const meals = () => FED.reduce((s, k) => s + this.has(k), 0);
    for (let i = 0; i < 4 && meals() < n && !this.over; i++) {
      const had = meals(); for (const k of FED) if (this.stored(k) && meals() < n) await this.#fromStore(k, this.has(k) + n - meals()); if (meals() >= n) break;
      for (const k of FED) if (SMELTS[k] && this.owned(SMELTS[k]) && meals() < n) await this.get(k, this.has(k) + Math.min(n - meals(), this.owned(SMELTS[k]))); if (meals() >= n) break;
      if (this.ways.has('gather') && near(this.bot, 'wheat', 32)) await this.do('harvest', {}); if (this.owned('wheat') >= 3 && meals() < n) await this.get('bread', this.has('bread') + Math.min(n - meals(), Math.floor(this.owned('wheat') / 3))); if (meals() >= n) break;
      const kinds = ['cow', 'pig', 'sheep', 'chicken']; const herd = () => kinds.map((k) => [k, seenAnimals(this.bot, k).length]).sort((a, b) => b[1] - a[1])[0]; let [kind, seen] = herd();
      if (!seen && this.ways.has('fish') && this.has('fishing_rod') && !this.SKILLS.fish.needs(this.bot, {}).length) { const r = await this.do('fish', { count: Math.min(20, n - meals() + 1) }); if (r.out?.catches) { this.told.push(r.out.told); continue; } }
      if (!seen && this.ways.has('hunt') && !isNight(this.bot)) { const s = await this.#look('cow'); if (!s) [kind, seen] = herd(); else { kind = 'cow'; seen = Math.max(1, herd()[1]); } }
      if (seen && this.ways.has('hunt')) { const want = Math.min(12, Math.ceil((n - meals()) / 2)); const c = seen > 3 ? Math.min(want, seen - 2) : want; const r = await this.do('hunt', { animal: kind, count: c }); if (r.out?.killed) { this.told.push(`hunted ${r.out.count ?? 1} ${kind}${seen > 3 ? ', and left two that can have young' : ''}`); continue; } }
      if (meals() <= had) break;
    }
    if (meals() < n) this.why('food', isNight(this.bot) ? 'it is night, and nothing to eat is in sight' : 'it looked round about and found no more'); return meals() >= n;
  }

  /** Takes down what it put up on the way only to climb: towers of cobblestone stood beside every tree. */
  async tidy() {
    const l = this.bot.inhabitant?.leftovers?.since?.(this.began) ?? []; const me = this.bot.entity.position; for (const g of l.filter((x) => Math.hypot(x.x - me.x, x.z - me.z) < 40).slice(0, 6)) { if (this.over) break; await this.do('take_down', { x: g.x, y: g.y, z: g.z }); }
  }

  words() { const lack = [...this.lack].slice(0, 5).map(([k, w]) => `${k}: ${w}`).join('; '); return `${this.told.slice(-12).join('; ') || 'nothing came of it'}${lack ? `. Not got: ${lack}` : ''}`; }
}

const ANY = /^(log|planks|bed|wool|door|fence|slab|stairs|boat)$/;
/** log, planks, door ...: the kind it has most of, or sees. */
function which(bot, e, item) {
  if (!ANY.test(item)) return item; if (item === 'wool' || item === 'bed') { const c = ['white', 'black', 'brown', 'gray', 'light_gray'].sort((a, b) => e.owned(`${b}_wool`) - e.owned(`${a}_wool`))[0]; return `${c}_${item}`; }
  const woods = ['oak', 'birch', 'spruce', 'jungle', 'acacia', 'dark_oak', 'cherry']; const score = (w) => e.owned(`${w}_planks`) + 4 * e.owned(`${w}_log`) + (near(bot, `${w}_log`, 48) ? 3 : 0); return `${woods.sort((a, b) => score(b) - score(a))[0]}_${item}`;
}

/** Fetches what a list asks for, as much as the pockets hold. @param {Record<string,number>} needed */
export async function fetchAll(bot, e, needed) { for (const [k, n] of Object.entries(needed)) { if (e.over || bot.inventory.emptySlotCount() < 5) break; await e.get(k, n); } await e.tidy(); }

/** `ways` as it was given: a list in words, or nothing for every way there is. */
export const waysIn = (t) => { const l = String(t ?? '').toLowerCase().split(/[^a-z]+/).filter((w) => WAYS_TO.includes(w)); return l.length ? l : WAYS_TO; };

export const errandFor = async (bot, a, minutes, ways = waysIn(a.ways)) => new Errand(bot, { ways, within: a.within ?? null, SKILLS: (await import('./skills.js')).SKILLS, stores: a._stores ?? [], mine: a._mine ?? null, minutes });

export const OBTAIN = {
  get: {
    description: 'Get hold of a thing by whatever way it knows: out of its own chests, by crafting, smelting, felling, gathering, hunting or digging on in the mine it knows, with every step in between: the tools, the table, the furnace, the fuel. item is the exact name, or log, planks, wool, bed, door, or food for cooked meals; count is how many it is to carry in the end (for food, meals). ways is which ways it is willing to go, out of chests, craft, smelt, gather, mine, hunt, fish, search (default all of them; "chests, craft" stays at home and touches no animal), and within how many blocks from here it will go for it (default no limit). It ends when it has them, or tells what is in the way. Ore that is not in sight has to be dug for first.',
    args: { item: 'string', count: 'number?', ways: 'string?', within: 'number?' }, timeout_s: 900, retry_when: ['inventory', 'sight', 'time'],
    needs: (bot, a) => (a.item === 'food' || ANY.test(a.item) || mc.getItemId(a.item) != null ? [] : [`a thing called ${a.item}`]),
    run: async (bot, a) => {
      const e = await errandFor(bot, a, 13); const n = Math.max(1, Math.round(a.count ?? (a.item === 'food' ? 6 : 1))); let ok; a._item = a.item === 'food' ? 'food' : which(bot, e, a.item);
      if (a.item === 'food') ok = await e.food(n); else ok = await e.get(a._item, n); await e.tidy(); a._ok = ok; const told = e.words(); skills.log(bot, told); return { told, item: a._item, carries: a.item === 'food' ? undefined : e.has(a._item) };
    },
    done: (_bot, a) => a._ok === true,
  },
};

