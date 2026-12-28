// Acts toward players (prompt 02a): give them something, lead them somewhere, and notice what they give it.
// Each skill follows the contract in skills.js. Who to give to or lead is the Planner's choice.
import * as skills from '../src/agent/library/skills.js';
import Vec3 from 'vec3';
import { inv, has, dist } from './helpers.js';
import { canSeeEntity } from './perceive.js';

const WAIT_AT = 6;      // blocks: further behind than this, the leader stops and waits
const GIVE_UP_AT = 24;  // blocks: further than this ...
const GIVE_UP_S = 30;   // ... for this long, and the one being led has wandered off
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Watches who throws and who picks up items. The game shows a player throwing an item from their hand and the item
 * flying to whoever picks it up; that is all this uses.
 */
export function installSocial(bot, emit) {
  const thrower = new Map(); // item entity id -> name of the player it came from
  const collected = [];      // {by, item, count, at}, the last 100 pickups by players
  bot.on('entitySpawn', (e) => {
    if (e.name !== 'item' || !e.position) return;
    for (const p of Object.values(bot.players)) {
      const pe = p.entity;
      if (!pe || pe === bot.entity) continue;
      if (pe.position.offset(0, 1.3, 0).distanceTo(e.position) < 1.6) { thrower.set(e.id, p.username); break; }
    }
  });
  bot.on('playerCollect', (collector, item) => {
    let it = null;
    try { it = item.getDroppedItem?.(); } catch { /* not an item */ }
    const name = it?.name ?? null;
    const count = it?.count ?? 1;
    const from = thrower.get(item.id) ?? null;
    thrower.delete(item.id);
    if (collector === bot.entity) {
      if (from && name) emit('received', { from, item: name, count });
      return;
    }
    if (collector?.type === 'player' && name) {
      collected.push({ by: collector.username, item: name, count, at: Date.now() });
      if (collected.length > 100) collected.shift();
    }
  });
  bot.on('entityGone', (e) => { if (thrower.size > 500) thrower.clear(); else if (e.name !== 'item') thrower.delete(e.id); });
  bot.inhabitant = { ...(bot.inhabitant ?? {}), collectedBy: (name, since) => collected.filter((c) => c.by === name && c.at >= since) };
}

/** Who can be seen, for a refusal: whoever is out of sight can still be asked over the chat where they are. */
function whoIsIn(bot) { const l = Object.keys(bot.players ?? {}).filter((n) => n !== bot.username && seenPlayer(bot, n)); return ` (${l.length ? `in sight ${l.length > 1 ? 'are' : 'is'} ${l.join(', ')}` : 'nobody is in sight'}; it can ask over the chat where they are, and go there)`; }

/** A player it can see, by name, or null. */
export function seenPlayer(bot, name) {
  const pe = bot.players[name]?.entity;
  if (!pe || pe === bot.entity) return null;
  const head = bot.entity.position.offset(0, bot.entity.eyeHeight ?? 1.62, 0);
  return dist(bot, pe.position) <= 32 && canSeeEntity(bot, head, pe) ? pe : null;
}

/** Dropped items of a kind it can see, nearest first. */
function seenDrops(bot, name) {
  const head = bot.entity.position.offset(0, bot.entity.eyeHeight ?? 1.62, 0);
  return Object.values(bot.entities)
    .filter((e) => e.name === 'item' && e.position && dist(bot, e.position) <= 16 && canSeeEntity(bot, head, e))
    .filter((e) => { try { return !name || e.getDroppedItem()?.name === name; } catch { return false; } })
    .sort((x, y) => dist(bot, x.position) - dist(bot, y.position));
}

export const SOCIAL = {
  pick_up: {
    description: 'Walk over to an item lying on the ground that it can see, and pick it up.',
    args: { item: 'string' },
    timeout_s: 60, retry_when: ['inventory', 'creatures'],
    needs: (bot, a) => (seenDrops(bot, a.item).length ? [] : [`a ${a.item} lying on the ground in sight`]),
    run: async (bot, a) => {
      const e = seenDrops(bot, a.item)[0];
      await skills.goToPosition(bot, Math.floor(e.position.x), Math.floor(e.position.y), Math.floor(e.position.z), 0);
      for (let i = 0; i < 12 && !bot.interrupt_code && bot.entities[e.id]; i++) await wait(250);
    },
    done: (bot, a, before) => (inv(bot)[a.item] ?? 0) > (before[a.item] ?? 0),
  },

  give: {
    description: 'Give items it carries to a player it can see: it walks up and throws them to them.',
    args: { player: 'string', item: 'string', count: 'number?' },
    timeout_s: 120, retry_when: ['inventory', 'creatures'],
    needs: (bot, a) => {
      const miss = [];
      if (!has(bot, a.item, a.count ?? 1)) miss.push(`${a.count ?? 1} ${a.item} in its inventory`);
      if (!seenPlayer(bot, a.player)) miss.push(`${a.player} in sight${whoIsIn(bot)}`);
      return miss;
    },
    run: async (bot, a) => { a._t0 = Date.now(); await skills.giveToPlayer(bot, a.item, a.player, a.count ?? 1); await wait(800); },
    done: (bot, a, before) => {
      const given = (bot.inhabitant?.collectedBy?.(a.player, a._t0 ?? Date.now()) ?? []).filter((c) => c.item === a.item).reduce((n, c) => n + c.count, 0);
      return (inv(bot)[a.item] ?? 0) <= (before[a.item] ?? 0) - (a.count ?? 1) && given >= (a.count ?? 1);
    },
  },

  follow: {
    description: 'Walk along with a player it can see, wherever they go, for a number of seconds (at most 300). Also the way to come to somebody: a few seconds are enough for that.',
    args: { player: 'string', seconds: 'number' },
    timeout_s: 320, retry_when: ['creatures'],
    needs: (bot, a) => (seenPlayer(bot, a.player) ? [] : [`${a.player} in sight${whoIsIn(bot)}`]),
    run: async (bot, a) => {
      const them = () => bot.players[a.player]?.entity ?? null; const t0 = Date.now();
      // it takes as long as it takes to reach them; from then on the time counts
      while (!bot.interrupt_code && them() && dist(bot, them().position) > 4 && Date.now() - t0 < 60_000) await skills.followPlayer(bot, a.player, 3, 2);
      if (!bot.interrupt_code) await skills.followPlayer(bot, a.player, 3, Math.min(300, Math.max(1, a.seconds)));
      return { seconds: Math.round((Date.now() - t0) / 1000) };
    },
    done: (bot, a) => { const t = bot.players[a.player]?.entity; return !!t && dist(bot, t.position) <= 8; },
  },

  lead: {
    description: 'Lead a player it can see to x y z: walk ahead, stop and look back when they fall behind, give up if they wander off.',
    args: { player: 'string', x: 'number', y: 'number', z: 'number' },
    timeout_s: 600, retry_when: ['creatures'],
    needs: (bot, a) => (seenPlayer(bot, a.player) ? [] : [`${a.player} in sight${whoIsIn(bot)}`]),
    run: async (bot, a) => {
      const goal = new Vec3(a.x, a.y, a.z);
      const them = () => bot.players[a.player]?.entity ?? null;
      const gap = () => { const t = them(); return t ? dist(bot, t.position) : Infinity; };
      let farSince = null;
      let waits = 0;
      while (!bot.interrupt_code) {
        if (dist(bot, goal) <= 3 && gap() <= WAIT_AT) return { waited: waits };
        if (gap() > WAIT_AT) {
          // stop, turn round and wait. Standing still on purpose is not being stuck, so the unstuck reflex rests
          // while it waits (only that one; the action manager wakes it again when the action ends)
          bot.pathfinder?.stop?.();
          bot.modes?.pause?.('unstuck');
          const t = them();
          if (t) await bot.lookAt(t.position.offset(0, 1.6, 0), false);
          if (gap() > GIVE_UP_AT) { farSince ??= Date.now(); if (Date.now() - farSince > GIVE_UP_S * 1000) throw new Error(`${a.player} wandered off.`); } else farSince = null;
          waits++;
          await wait(500);
          continue;
        }
        farSince = null;
        bot.modes?.unpause?.('unstuck');
        if (dist(bot, goal) <= 3) { await wait(500); continue; } // there; wait for them to come up
        // walk on; the watch below stops the walk as soon as they fall behind
        const watch = setInterval(() => { if (gap() > WAIT_AT) bot.pathfinder?.stop?.(); }, 250);
        try { await skills.goToPosition(bot, a.x, a.y, a.z, 2); } finally { clearInterval(watch); }
        // a look back now and then, as a guide does
        const t = them();
        if (t && !bot.interrupt_code) await bot.lookAt(t.position.offset(0, 1.6, 0), false);
      }
      return { waited: waits };
    },
    done: (bot, a) => {
      const t = bot.players[a.player]?.entity;
      return dist(bot, new Vec3(a.x, a.y, a.z)) <= 3.5 && !!t && dist(bot, t.position) <= WAIT_AT + 0.5;
    },
  },
};
