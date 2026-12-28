// What the work of its hands costs: how long blocks took that it broke without the tool they give way to, and how long
// they would have taken with a simple one. The game's own numbers. What to make of it is for whoever decides.
const KINDS = { axe: ['wood', 'an axe'], shovel: ['earth, sand or snow', 'a shovel'], pickaxe: ['rock', 'a pickaxe'] };
const LEAST_MS = 5000; // saved: less than that nobody would notice

/** Which tool a block gives way to, or null. */
export const toolFor = (block) => /mineable\/(axe|shovel|pickaxe)/.exec(block?.material ?? '')?.[1] ?? null;

/** Counts from the moment it is made; call it for the words, or null when nothing worth telling was done by hand. */
export function watchEffort(bot) {
  const sum = {};
  const on = (b) => {
    const kind = toolFor(b); const held = bot.heldItem;
    if (!kind || !b.digTime || String(held?.name ?? '').endsWith(`_${kind}`)) return;
    const simple = bot.registry?.itemsByName?.[`stone_${kind}`]?.id; if (simple == null) return;
    const s = sum[kind] ??= { n: 0, hand: 0, tool: 0 };
    s.n++; s.hand += b.digTime(held?.type ?? null, false, false, false, [], {}); s.tool += b.digTime(simple, false, false, false, [], {});
  };
  bot.on?.('diggingCompleted', on);
  return () => {
    bot.removeListener?.('diggingCompleted', on);
    const told = Object.entries(sum).filter(([, s]) => s.hand - s.tool >= LEAST_MS)
      .map(([k, s]) => `It broke ${s.n} blocks of ${KINDS[k][0]} without ${KINDS[k][1]}: ${Math.round(s.hand / 1000)} seconds of hitting, which ${KINDS[k][1]} of stone makes ${Math.max(1, Math.round(s.tool / 1000))}.`);
    return told.length ? told.join(' ') : null;
  };
}
