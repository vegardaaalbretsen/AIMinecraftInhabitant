// What the game's own tables say of a thing: what it is made of, what breaks it, what it gives, what it is good for. Any
// player can look this up in the recipe book or in what players have written down. It is asked for, and never pushed.
import * as mc from '../src/utils/mcdata.js';
import { SMELTS, givers } from './obtain.js';
import { whole } from './build/holds.js';

const PLACES = [[/ladder$/, 'hangs on the side of a whole block, not of a slab, a pane, a fence or the open side of stairs. One climbs it by walking against it, and steps off at the top onto a floor level with its last rung'], [/torch$/, 'stands on a whole block or hangs on the side of one; light 14, one less with every block'], [/_slab$/, 'half a block high: in a wall it leaves the other half open; two in one place make a whole one. Nothing hangs on its side'], [/_stairs$/, 'a step up of half a block, walked up without a jump; its back is whole, its front half open'], [/_fence$|_wall$/, 'one and a half high for whoever walks: nobody jumps over it'], [/_door$/, 'two high, stands on a whole block; opened by hand, except one of iron'], [/_trapdoor$/, 'lies over an opening of one block and is opened by hand; over a ladder it closes the way'], [/_bed$/, 'two blocks long, with air over both'], [/chest$/, 'opens only with no whole block on top; two side by side make one large one'], [/sapling$/, 'needs earth, light and some seven free blocks above it'], [/^(sand|red_sand|gravel)$|concrete_powder$/, 'falls when there is nothing under it'], [/glass_pane$/, 'thin: joins with whole blocks and panes beside it'], [/^crafting_table$/, 'worked at from four blocks away'], [/furnace$/, 'smelts one thing in 10 seconds; one coal does eight']];

/** @param {any} registry @param {(n:string)=>any[]|null} recipes */
export function facts(registry, recipes, name) {
  const item = registry.itemsByName[name]; const block = registry.blocksByName[name]; if (!item && !block) return null; const out = [];
  const say = (r) => `${Object.entries(r[0]).map(([k, n]) => `${n} ${k}`).join(' + ')} make ${r[1].craftedCount}`; const made = recipes(name) ?? [];
  if (made.length) out.push(`made of: ${made.slice(0, 3).map(say).join(', or ')}${made.length > 3 ? `, and ${made.length - 3} more ways with other kinds` : ''}`);
  if (SMELTS[name]) out.push(`smelted from ${SMELTS[name]}`); const into = Object.entries(SMELTS).filter(([, v]) => v === name).map(([k]) => k); if (into.length) out.push(`smelts into ${into.join(', ')}`);
  const from = givers(registry, name).filter((b) => b !== name); if (from.length && !made.length) out.push(`comes from ${from.slice(0, 4).join(', ')}`);
  if (block) {
    const tools = block.harvestTools ? Object.keys(block.harvestTools).map((id) => registry.items[id]?.name).filter(Boolean) : null; const kind = /mineable\/(\w+)/.exec(block.material ?? '')?.[1];
    if (tools?.length) out.push(`gives something only when broken with ${tools.slice(0, 6).join(', ')}`); else if (kind) out.push(`quickest with ${kind === 'axe' ? 'an' : 'a'} ${kind}, and by hand too`);
    const gives = (block.drops ?? []).map((d) => registry.items[typeof d === 'number' ? d : d.drop?.id ?? d.drop]?.name).filter(Boolean); if (gives.length && gives.some((g) => g !== name)) out.push(`broken it gives ${[...new Set(gives)].join(', ')}`);
    out.push(block.boundingBox === 'empty' ? 'one walks through it, and nothing hangs on it' : whole(name) ? 'a whole block: other things hang on it and stand on it' : 'not a whole block'); if (block.emitLight) out.push(`gives light ${block.emitLight}`); if (block.hardness < 0) out.push('cannot be broken');
  }
  const p = PLACES.find(([re]) => re.test(name)); if (p) out.push(p[1]); const food = registry.foodsByName?.[name]; if (food) out.push(`fills ${food.foodPoints} of 20`); if (item?.maxDurability) out.push(`stands ${item.maxDurability} uses`); if (item && item.stackSize !== 64) out.push(`${item.stackSize} to a slot`);
  const parts = Object.keys(registry.itemsByName).filter((n) => n !== name && (USES.get(name)?.has(n) ?? false)); if (parts.length) out.push(`goes into ${parts.slice(0, 14).join(', ')}${parts.length > 14 ? ` and ${parts.length - 14} more` : ''}`);
  return `${name}: ${out.join('; ')}.`;
}
const USES = new Map(); // item -> what it goes into
export function learnUses(registry, recipes) { if (USES.size) return; for (const n of Object.keys(registry.itemsByName)) for (const r of recipes(n) ?? []) for (const k of Object.keys(r[0])) { if (!USES.has(k)) USES.set(k, new Set()); USES.get(k).add(n); } }

const names = (a) => String(a.item ?? '').split(/[\s,]+/).filter(Boolean).slice(0, 5);
export const LOOKUP = {
  look_up: {
    description: 'Look up what is known of things in the game: what an item or block is made of and goes into, which tool it takes, what it gives, how it stands or hangs, how it fills. item is one exact name, or up to five with commas. It takes no time.',
    args: { item: 'string' }, timeout_s: 30, retry_when: [],
    needs: (bot, a) => names(a).filter((n) => !bot.registry.itemsByName[n] && !bot.registry.blocksByName[n]).map((n) => `a thing called ${n}`),
    run: async (bot, a) => { const r = (n) => mc.getItemCraftingRecipes(n); learnUses(bot.registry, r); return { told: names(a).map((n) => facts(bot.registry, r, n)).join('\n') }; },
    done: () => true,
  },
};
