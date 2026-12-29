// Fishing: food from the bank, without going into the water. Nobody could, so everybody swam after salmon, among the drowned.
import Vec3 from 'vec3';
import * as skills from '../src/agent/library/skills.js';
import { inv, has } from './helpers.js';

const AIR = /^(air|cave_air)$/; const FAR = 32; const BITE_MS = 45_000;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** How open the water is round a spot: a float needs some room, or it lands on the bank. */
const room = (at, p) => { let n = 0; for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) if (at(p.offset(x, 0, z))?.name === 'water' && AIR.test(at(p.offset(x, 1, z))?.name ?? '')) n++; return n; };

/** Where to stand and where to cast: dry ground with open water two to six blocks off, no lower than five under the feet. @returns {{stand:any, cast:any}|null} */
export function bank(at, waters, me) {
  const casts = waters.filter((p) => room(at, p) === 9).sort((a, b) => a.distanceTo(me) - b.distanceTo(me)).slice(0, 60); let best = null;
  for (const c of casts) for (let dx = -5; dx <= 5; dx++) for (let dz = -5; dz <= 5; dz++) {
    const gap = Math.hypot(dx, dz); if (gap < 2 || gap > 5.5) continue;
    for (let dy = 1; dy <= 4; dy++) {
      const s = c.offset(dx, dy, dz); const under = at(s.offset(0, -1, 0)); if (under?.boundingBox !== 'block' || /leaves|magma/.test(under.name) || at(s)?.boundingBox !== 'empty' || /water|lava/.test(at(s).name) || at(s.offset(0, 1, 0))?.boundingBox !== 'empty') continue;
      const cost = s.distanceTo(me) + dy * 2; if (!best || cost < best.cost) best = { stand: s, cast: c, cost };
      break;
    }
  }
  return best;
}

const find = (bot) => bank((p) => bot.blockAt(p, false), bot.findBlocks({ matching: (b) => b?.name === 'water', maxDistance: FAR, count: 1500 }), bot.entity.position);

export const FISHING = {
  fish: {
    description: 'Fish with a rod from the bank, standing dry, at open water within 32 blocks: a bite comes every 5 to 30 seconds, mostly cod or salmon, now and then something else. count is how many catches (default 5, at most 20). Needs a fishing_rod (3 sticks and 2 string).',
    args: { count: 'number?' }, timeout_s: 660, retry_when: ['inventory', 'place'],
    needs: (bot, a) => { const miss = []; if (!has(bot, 'fishing_rod')) miss.push('a fishing_rod in its inventory (3 stick and 2 string; string falls from spiders)'); a._bank = find(bot); if (!a._bank) miss.push('open water within 32 blocks, three by three at least, with dry ground beside it'); return miss; },
    run: async (bot, a) => {
      const want = Math.min(20, Math.max(1, Math.round(a.count ?? 5))); const { stand, cast } = a._bank; a._caught = 0; let dull = 0; const had = { ...inv(bot) };
      await skills.goToPosition(bot, stand.x, stand.y, stand.z, 0.5); bot.modes?.pause?.('unstuck'); // whoever fishes stands still
      while (a._caught < want && dull < 3 && !bot.interrupt_code) {
        const rod = bot.inventory.items().find((i) => i.name === 'fishing_rod'); if (!rod) { skills.log(bot, 'The rod is worn out.'); break; }
        const before = JSON.stringify(inv(bot)); await bot.equip(rod, 'hand'); await bot.lookAt(new Vec3(cast.x + 0.5, cast.y + 2.2, cast.z + 0.5), true); await wait(250);
        const bite = bot.fish().then(() => true, () => false); const t = Date.now(); let got = null; bite.then((g) => { got = g; });
        while (got == null && !bot.interrupt_code && Date.now() - t < BITE_MS) await wait(150);
        if (got == null) { bot.activateItem(); await wait(500); dull++; continue; } // drawn in with nothing on it
        for (let i = 0; i < 14 && JSON.stringify(inv(bot)) === before; i++) await wait(150); // it flies to the hand
        if (got) { a._caught++; dull = 0; } else dull++;
      }
      const now = inv(bot); const got = Object.keys(now).filter((k) => k !== 'fishing_rod' && now[k] > (had[k] ?? 0)).map((k) => `${now[k] - (had[k] ?? 0)} ${k}`).join(', ');
      const told = `${a._caught} catches${got ? `: ${got}` : ''}`; skills.log(bot, told); return { catches: a._caught, told };
    },
    done: (_bot, a) => a._caught >= Math.min(20, Math.max(1, Math.round(a.count ?? 5))),
  },
};
