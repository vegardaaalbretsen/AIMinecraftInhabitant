// Needs: how strongly the body pulls at the character right now, read from the game. Each is 0 (fine) to 1 (urgent).
// These are drives, not goals: they never say what to do about them. Phase 03b adds the needs that come from the
// character itself (curiosity, pride, company); phase 01 has only the ones the body reports.

const PHANTOM_DAYS = 3; // Minecraft sends phantoms after three days without sleep

/**
 * @param {object} p a Perception from the body
 * @param {{lastSleptDay?:number|null}} history
 */
export function needs(p, { lastSleptDay = null } = {}) {
  const hostiles = (p.entities ?? []).filter((e) => e.hostile);
  const closest = hostiles.length ? Math.min(...hostiles.map((e) => e.distance)) : null;
  const foodCarried = Object.entries(p.inventory ?? {}).filter(([n]) => EDIBLE.test(n)).reduce((s, [, c]) => s + c, 0);
  const day = p.where?.mc_day ?? null;
  const awakeDays = day != null && lastSleptDay != null ? Math.max(0, day - lastSleptDay) : null;
  const night = p.is_day === false;

  const out = {
    health: level(1 - (p.health ?? 20) / 20, `${round(p.health)} of 20 health`),
    hunger: level(1 - (p.food ?? 20) / 20, `${p.food ?? '?'} of 20 food, carries ${foodCarried} food`),
    safety: level(
      Math.max(closest == null ? 0 : Math.max(0, 1 - closest / 16), night && !p.roof ? 0.5 : 0, p.in_water && (p.oxygen ?? 20) < 10 ? 0.8 : 0),
      [hostiles.length ? `${hostiles.length} hostile in sight, closest ${closest} blocks` : 'no hostile in sight', night ? (p.roof ? 'night, under a roof' : 'night, under open sky') : 'day'].join('; '),
    ),
    rest: level(awakeDays == null ? (night ? 0.4 : 0) : Math.min(1, awakeDays / PHANTOM_DAYS),
      awakeDays == null ? 'has not slept in this life yet' : `${awakeDays} day(s) since it last slept`),
  };
  return out;
}

const level = (v, why) => ({ level: Math.round(Math.min(1, Math.max(0, v)) * 100) / 100, why });
const round = (v) => (v == null ? '?' : Math.round(v * 10) / 10);
// Item names that are food. A rough test for the needs summary only; the body's eat skill knows exactly.
const EDIBLE = /^(apple|golden_apple|enchanted_golden_apple|bread|cookie|melon_slice|sweet_berries|glow_berries|carrot|golden_carrot|potato|baked_potato|beetroot|beetroot_soup|mushroom_stew|rabbit_stew|suspicious_stew|pumpkin_pie|dried_kelp|honey_bottle|chorus_fruit|(cooked_)?(beef|porkchop|chicken|mutton|rabbit|cod|salmon)|tropical_fish)$/;
