// A body that does nothing by itself. It joins, keeps its reflexes and reports what happens to it.
// It uses Mindcraft's bot setup, reflexes and modes, but not Mindcraft's Agent: no model, no prompts,
// no hello message, no narration, no /skin command, and no chat unless the mind says something.
import path from 'node:path';
import pathfinderPkg from 'mineflayer-pathfinder';
import { ROOT } from '../../config/load.js';
import { setSettings } from '../src/agent/settings.js';
import { MODES } from './modes.js';
import { whereIs } from './interface.js';
import { installKnown } from './known.js';
import { installDatapackRecipes } from './recipes.js';
import { installLeashes } from './animals.js';
import { installSocial } from './social.js';
import { installHearing, speech } from './hearing.js';
import { installDiggings } from './diggings.js';
import { installDug } from './dug.js';
import { installLeftovers } from './leftovers.js';
import { handmade } from './hand.js';
import { installHouse } from './house.js';
import { installContainerWatch } from './containers.js';

/**
 * @param {{host:string, port:number, name:string, version:string, emit:(kind:string, details?:object)=>void, onBot?:(bot:any)=>void}} o
 * @returns {Promise<{bot:any, quit:()=>void, runner:any, perceive:()=>object}>} resolves once the bot has spawned
 */
export async function startBody({ hears = {}, host, port, name, version, emit, onBot = () => {}, life = null }) {
  setSettings({
    host, port, auth: 'offline', minecraft_version: version,
    bot_view_distance: 8, narrate_behavior: false, block_place_delay: 0,
    allow_insecure_coding: false, init_message: '', blocked_actions: [],
  });
  noLongDrops();
  installDatapackRecipes(version); // before Mineflayer and Mindcraft read the recipes
  // Imported after the settings are in place: mcdata reads them when it loads.
  const { initBot } = await import('../src/utils/mcdata.js');
  const { watchAggro, isHostile } = await import('../src/agent/library/mobs.js');
  const { installReflexes } = await import('../src/agent/reflexes.js');
  const { initModes } = await import('../src/agent/modes.js');
  const { ActionManager } = await import('../src/agent/action_manager.js');
  const { createRunner } = await import('./runner.js');
  const { perceive } = await import('./perceive.js');
  const { survey } = await import('./build/builder.js');
  const { room } = await import('./room.js');
  const { unknownNames } = await import('./names.js');
  const { describeSkills } = await import('./skills.js');

  const bot = initBot(name);
  onBot(bot);
  // Mineflayer adds bot.chat and bot.findBlocks when its plugins load on 'inject_allowed', one tick after createBot.
  // This listener is added after the plugin loader's, so it runs after they exist.
  bot.once('inject_allowed', () => { guardChat(bot, emit); installDug(bot); installKnown(bot, { file: life ? path.join(ROOT, 'data', life, 'known.json') : null, eyes: true }); installLeashes(bot); installLeftovers(bot, { file: life ? path.join(ROOT, 'data', life, 'leftovers.json') : null, builtFile: life ? path.join(ROOT, 'data', life, 'built.json') : null }); installHouse(bot); bot.inhabitant.hand = handmade({ file: life ? path.join(ROOT, 'data', life, 'hand.json') : null }); installSocial(bot, emit); installHearing(bot, emit, hears); installContainerWatch(bot, emit); installDiggings(bot, emit); bot.inhabitant = { ...(bot.inhabitant ?? {}), emit, lifeName: life ?? name }; });
  // The names of the kinds of damage come once, while joining.
  bot._client.on('registry_data', (packet) => {
    if (String(packet.id).endsWith('damage_type') && packet.entries) bot.inhabitant = { ...(bot.inhabitant ?? {}), damageTypes: packet.entries.map((e) => String(e.key).replace('minecraft:', '')) };
  });
  keepOwnThings();
  watchAggro(bot);
  installReflexes(bot);

  // The part of Mindcraft's Agent that the modes and actions need. It never calls a model.
  const shim = {
    name, bot, shut_up: true,
    self_prompter: { isActive: () => false, stopLoop() {}, shouldInterrupt: () => false },
    prompter: { getInitModes: () => MODES },
    history: { add() {}, save() {} },
    isIdle() { return !shim.actions.executing && !shim.actions.waiting; },
    clearBotLogs() { bot.output = ''; bot.interrupt_code = false; },
    requestInterrupt() { bot.interrupt_code = true; bot.stopDigging(); bot.collectBlock?.cancelTask(); bot.pathfinder.stop(); bot.pvp?.stop(); },
    // Mindcraft would prompt its model here. This body only reports it.
    handleMessage(source, message) { emit('mode_interrupted', { source, message: String(message).slice(0, 2000) }); return Promise.resolve(false); },
    openChat() { /* never: narration is off and the body does not speak for itself */ },
    cleanKill(msg) { emit('reflex_gave_up', { message: msg }); setTimeout(() => process.exit(1), 200); },
  };
  shim.actions = new ActionManager(shim);
  // Report each reflex that takes over, so the mind knows why its action stopped. idle_staring only turns the head.
  const runAction = shim.actions.runAction.bind(shim.actions);
  shim.actions.runAction = async (label, fn, opts) => {
    const reflex = label.startsWith('mode:') && label !== 'mode:idle_staring' ? label.slice(5) : null;
    if (!reflex) return runAction(label, fn, opts);
    const t0 = Date.now();
    bot.inhabitant = { ...(bot.inhabitant ?? {}), lastReflex: reflex };
    emit('reflex_started', { reflex, health: bot.health });
    const r = await runAction(label, fn, opts);
    emit('reflex_finished', { reflex, ms: Date.now() - t0, health: bot.health, said: bot.modes?.flushBehaviorLog?.()?.slice(-500) ?? '' });
    return r;
  };
  initModes(shim);

  const spawned = new Promise((resolve, reject) => {
    bot.once('spawn', resolve);
    bot.once('end', (reason) => reject(new Error(`Connection ended before spawn: ${reason}`)));
    bot.once('kicked', (reason) => reject(new Error(`Kicked before spawn: ${flat(reason)}`)));
    bot.once('error', reject);
  });

  bot.once('login', () => emit('connected', { username: bot.username }));
  bot.on('kicked', (reason) => emit('kicked', { reason: flat(reason) }));
  bot.on('end', (reason) => emit('disconnected', { reason: String(reason) }));
  // What it carried when it died: Mineflayer has emptied its copy of the inventory by the time it says so.
  let carried = {};
  const watchPack = setInterval(() => { if (bot.health > 0 && bot.inventory) { carried = {}; for (const it of bot.inventory.items()) carried[it.name] = (carried[it.name] ?? 0) + it.count; } }, 500);
  bot.once('end', () => clearInterval(watchPack));
  bot.on('death', () => { emit('death', { carried }); carried = {}; });
  bot.on('sleep', () => { const b = bot.findBlock({ matching: (x) => /_bed$/.test(x.name), maxDistance: 5 }); emit('slept', b ? { bed: { x: b.position.x, y: b.position.y, z: b.position.z } } : {}); });
  bot.on('wake', () => emit('woke', { time_of_day: bot.time?.timeOfDay ?? null }));
  bot.on('messagestr', (message, _pos, json) => {
    if (json?.translate?.startsWith('death') && message.startsWith(bot.username)) emit('death', { message });
  });
  bot.on('entitySpawn', (e) => {
    if (e?.name === 'phantom' && bot.entity && e.position.distanceTo(bot.entity.position) < 64) emit('phantom_seen', { id: e.id, distance: Math.round(e.position.distanceTo(bot.entity.position)) });
  });

  await spawned;
  emit('spawned', { health: bot.health, food: bot.food });
  bot.on('respawn', () => emit('respawned', {}));

  // As in Mindcraft's Agent: eat when hungry, but not with an enemy close by unless starving.
  bot.autoEat.options = { priority: 'foodPoints', startAt: 14, bannedFood: ['rotten_flesh', 'spider_eye', 'poisonous_potato', 'pufferfish', 'chicken'] };
  const eat = bot.autoEat.eat;
  bot.autoEat.eat = async (...args) => {
    if (bot.food > 6 && bot.entity) {
      if (bot.in_combat) return false;
      for (const id in bot.entities) {
        const e = bot.entities[id];
        if (e !== bot.entity && isHostile(e) && e.position.distanceTo(bot.entity.position) < 6) return false;
      }
    }
    return eat(...args);
  };

  bot.on('idle', () => { bot.clearControlStates(); bot.pathfinder.stop(); bot.modes.unPauseAll(); });
  bot.on('health', () => { if (bot.health < (bot._prevHealth ?? 20)) { bot.lastDamageTime = Date.now(); bot.lastDamageTaken = (bot._prevHealth ?? 20) - bot.health; } bot._prevHealth = bot.health; });
  bot.lastDamageTime = 0;
  reportDamageAndDanger(bot, emit, isHostile, perceive);

  // Mindcraft's mode loop: one update at a time, every 300 ms.
  let running = true;
  (async () => {
    while (running) {
      const start = Date.now();
      try { await bot.modes.update(); } catch (err) { console.error('[body] mode update failed:', err); }
      await new Promise((r) => setTimeout(r, Math.max(0, 300 - (Date.now() - start))));
    }
  })();
  bot.once('end', () => { running = false; });
  bot.emit('idle');

  const runner = createRunner({ bot, actions: shim.actions });
  return { bot, runner, perceive: () => perceive(bot, isHostile), survey: (a) => survey(bot, a), room: (a) => room(bot, a), say: (a) => bot.say(a?.text, a?.to ?? null), unknownNames: (a) => unknownNames(bot.registry, a), skills: describeSkills, quit: () => { running = false; bot.quit(); } };
}

/**
 * damaged: health went down; hits within 1 s are summed into one event.
 * danger: a hostile creature came into sight within 16 blocks; each creature once per minute.
 */
function reportDamageAndDanger(bot, emit, isHostile, perceive) {
  let pending = null;
  let prev = bot.health;
  // What hit it, as a player feels it: the kind of hurt, who did it, and from which side, even when it stands behind it.
  let hurt = null;
  bot._client.on('damage_event', (packet) => {
    if (packet.entityId !== bot.entity?.id) return;
    const src = bot.entities[packet.sourceCauseId - 1];
    hurt = { at: Date.now(), cause: bot.inhabitant?.damageTypes?.[packet.sourceTypeId] ?? null, by: src ? (src.username ?? src.name) : null, from: src?.position ? side(bot.entity.position, src.position) : null };
  });
  bot.on('health', () => {
    const lost = prev - bot.health;
    prev = bot.health;
    if (!(lost > 0)) return;
    if (!pending) {
      pending = { amount: 0 };
      setTimeout(() => {
        const near = perceive(bot, isHostile, { blocks: false }).entities.filter((e) => e.distance <= 6 && e.kind !== 'object').slice(0, 3).map((e) => e.name);
        emit('damaged', { amount: Math.round(pending.amount * 10) / 10, health: Math.round(bot.health * 10) / 10, food: bot.food,
          ...(hurt && Date.now() - hurt.at < 3000 ? { cause: hurt.cause, by: hurt.by, from: hurt.from } : {}),
          near, in_water: !!bot.entity?.isInWater, on_fire: !!bot.entity?.onFire, oxygen: bot.oxygenLevel ?? null });
        pending = null;
      }, 1000);
    }
    pending.amount += lost;
  });
  const told = new Map(); // entity id -> when reported
  const timer = setInterval(() => {
    if (!bot.entity) return;
    let seen;
    try { seen = perceive(bot, isHostile, { blocks: false }).entities.filter((e) => e.hostile && e.distance <= 16); } catch { return; }
    const now = Date.now();
    for (const e of seen) {
      if (now - (told.get(e.id) ?? 0) < 60_000) continue;
      told.set(e.id, now);
      emit('danger', { creature: e.name, distance: e.distance, x: e.x, y: e.y, z: e.z });
    }
    for (const [id, t] of told) if (now - t > 300_000) told.delete(id);
  }, 1000);
  bot.once('end', () => clearInterval(timer));
}

/**
 * The path finder takes a drop of any height when it expects to land in water. It missed the water and fell 19
 * blocks (20 health to 4). Now a drop into water is held to the same height as any other: 4 blocks.
 */
function noLongDrops() {
  const proto = pathfinderPkg.Movements.prototype;
  if (proto.noLongDrops) return;
  const land = proto.getLandingBlock; // every way down asks this one: stepping off an edge, and digging out its own floor
  proto.getLandingBlock = function (node, dir) {
    const b = land.call(this, node, dir);
    return b?.position && node.y - b.position.y > this.maxDropDown ? null : b;
  };
  proto.noLongDrops = true;
}

/** The side something is on, as a compass direction. */
function side(me, it) {
  const ns = it.z - me.z; const ew = it.x - me.x;
  const names = [Math.abs(ns) > Math.abs(ew) / 2 ? (ns < 0 ? 'north' : 'south') : '', Math.abs(ew) > Math.abs(ns) / 2 ? (ew < 0 ? 'west' : 'east') : ''];
  return names.filter(Boolean).join('-') || null;
}

/** The body never types a slash command (fair play), and says nothing unless the mind asks through say(). */
function guardChat(bot, emit) {
  const chat = bot.chat.bind(bot);
  bot.chat = (text) => {
    emit('blocked_command', { text: String(text).slice(0, 200), reason: String(text).startsWith('/') ? 'commands are not allowed' : 'only the mind may speak' });
  };
  bot.whisper = (user, text) => bot.chat(`/tell ${user} ${text}`);
  // speech() leaves no way to type a command; /tell is how the game itself speaks to one player alone
  bot.say = (text, to = null) => { const line = speech(text, to); if (line) chat(line); return line; };
}

const flat = (r) => (typeof r === 'string' ? r : JSON.stringify(r)).slice(0, 500);

export { whereIs };

/** No path goes through a bed, a furnace or a table: Halvor dug through his own bed on the way to his chest. The pathfinder spares only chests by itself. */
function keepOwnThings() {
  const M = pathfinderPkg.Movements.prototype; if (M.sparesOwnThings) return;
  M.sparesOwnThings = true; const safe = M.safeToBreak;
  M.safeToBreak = function (block, ...rest) { return !/_bed$|chest$|barrel$|furnace$|smoker$|crafting_table$|shulker_box$|anvil$|brewing_stand$|enchanting_table$/.test(block?.name ?? '') && safe.call(this, block, ...rest); };
}
