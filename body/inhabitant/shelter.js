// Closing itself in, as one action. The reflexes could do this all along (Mindcraft's digIn); the Planner had to dig and
// place block by block, and left the hole open more often than not. Whether and when to do it stays the Planner's choice.
import * as skills from '../src/agent/library/skills.js';
import { inv, isNight } from './helpers.js';

const ENOUGH = 10; // blocks: a cell one wide and two high, closed all round on open ground
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const soil = (bot) => (inv(bot).dirt ?? 0) + (inv(bot).grass_block ?? 0);

async function shelter(bot, a) {
  a._closed = await skills.digIn(bot);
  if (!a._closed && !bot.interrupt_code && soil(bot) < ENOUGH) {
    await skills.collectBlock(bot, 'dirt', ENOUGH - soil(bot));
    if (!bot.interrupt_code) a._closed = await skills.digIn(bot);
  }
  if (!a._closed) { skills.log(bot, `Not closed in: it carries ${soil(bot)} dirt, and this spot may be uneven, wet or too hard to dig.`); return { ended: 'not closed in' }; }
  let ended = 'closed in';
  if (a.until_light && isNight(bot)) {
    bot.modes.pause('unstuck'); // standing still is the point
    const health = bot.health;
    while (!bot.interrupt_code) {
      if (!isNight(bot)) { ended = 'it is light'; break; }
      if (!skills.isSheltered(bot)) { ended = 'the shelter was opened'; break; }
      if (bot.health < health - 1) { ended = 'something hurt it inside'; break; }
      await wait(500);
    }
  }
  const p = bot.entity.position.floored();
  return { ended, told: `${ended}, at ${p.x} ${p.y} ${p.z}` };
}

export const SHELTER_SKILLS = {
  shelter: {
    description: 'Close itself in where it stands: a hole or cell just big enough, with solid blocks on every side and overhead, so nothing can reach it. Uses about 5 to 10 dirt it carries, or digs that much first. until_light: true to stay inside until morning. To come out, go_to any place: it digs its way.',
    args: { until_light: 'boolean?' },
    timeout_s: 780, retry_when: ['inventory'],
    needs: (bot) => (bot.entity.isInWater ? ['dry ground to stand on'] : []),
    run: shelter,
    done: (_bot, a) => a._closed === true,
  },
};
