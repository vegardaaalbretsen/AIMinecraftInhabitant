// The skill contract, tested without a Minecraft server: a fake bot and a fake action manager.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { setSettings } from '../src/agent/settings.js';

setSettings({ minecraft_version: '1.21.11', allow_insecure_coding: false });
const { createRunner, reasonFromMessage, inventoryChange } = await import('./runner.js');
const { SKILLS, checkArgs, describeSkills } = await import('./skills.js');
const { FAIL_REASONS } = await import('./interface.js');

function fakeBot(items = []) {
  const bot = new EventEmitter();
  bot.items = items;
  bot.inventory = { items: () => bot.items };
  return bot;
}
/** Runs the action like Mindcraft's ActionManager: returns {success, message, interrupted, timedout}. */
function fakeActions(bot, { interruptWith } = {}) {
  const a = {
    timedout: false, currentActionLabel: '', stopped: 0, running: null,
    async runAction(label, fn) {
      a.currentActionLabel = label;
      let release;
      const halted = new Promise((r) => { release = r; });
      a.running = { release };
      try {
        await Promise.race([fn(), halted]);
        return { success: true, message: 'Action output:\nok', interrupted: !!bot.interrupt_code, timedout: a.timedout };
      } catch (e) {
        return { success: false, message: String(e), interrupted: false, timedout: false };
      } finally { a.currentActionLabel = ''; a.running = null; bot.interrupt_code = false; if (interruptWith) a.currentActionLabel = interruptWith; }
    },
    async stop() { a.stopped++; bot.interrupt_code = true; a.running?.release(); },
  };
  return a;
}
const withSkill = async (name, def, fn) => { SKILLS[name] = def; try { await fn(); } finally { delete SKILLS[name]; } };
const base = { description: 'test', args: {}, timeout_s: 5, needs: () => [], run: async () => {}, done: () => true };

test('every failure reason the runner gives is a known word', async () => {
  const bot = fakeBot(); const r = createRunner({ bot, actions: fakeActions(bot) });
  const res = await r.run('no_such_skill');
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'unknown_skill');
  for (const m of ['Could not find a chest nearby.', 'No path to the goal', 'Don\'t have right tools to break stone.', 'You do not have any bread to eat.', 'something odd'])
    assert.ok(FAIL_REASONS.includes(reasonFromMessage(m)), m);
});

test('missing needs stop a skill before it runs, and say what is missing', async () => {
  let ran = false;
  await withSkill('t_needs', { ...base, needs: () => ['a bed it has seen nearby'], run: async () => { ran = true; } }, async () => {
    const bot = fakeBot(); const res = await createRunner({ bot, actions: fakeActions(bot) }).run('t_needs');
    assert.equal(res.reason, 'needs_missing');
    assert.deepEqual(res.missing, ['a bed it has seen nearby']);
    assert.equal(ran, false);
  });
});

test('wrong arguments are refused with bad_args', async () => {
  const bot = fakeBot(); const r = createRunner({ bot, actions: fakeActions(bot) });
  const res = await r.run('go_to', { x: 1, y: 'up', z: 3 });
  assert.equal(res.reason, 'bad_args');
  assert.equal(checkArgs(SKILLS.go_to, { x: 1, y: 2, z: 3 }), null);
});

test('success is judged by the game state, not by what the skill returned', async () => {
  const bot = fakeBot([{ name: 'oak_log', count: 1 }]);
  await withSkill('t_lies', { ...base, run: async () => true, done: (b, a, before) => (b.items[0].count > before.oak_log) }, async () => {
    const res = await createRunner({ bot, actions: fakeActions(bot) }).run('t_lies');
    assert.equal(res.ok, false, 'run said true, but nothing changed in the inventory');
    assert.equal(res.reason, 'not_finished');
  });
  await withSkill('t_works', { ...base, run: async () => { bot.items = [{ name: 'oak_log', count: 3 }]; return false; }, done: (b, a, before) => b.items[0].count > before.oak_log }, async () => {
    const res = await createRunner({ bot, actions: fakeActions(bot) }).run('t_works');
    assert.equal(res.ok, true);
    assert.deepEqual(res.gained, { oak_log: 2 });
  });
});

test('a newer action replaces the running one, and stop stops it', async () => {
  const bot = fakeBot(); const actions = fakeActions(bot); const r = createRunner({ bot, actions });
  await withSkill('t_long', { ...base, run: () => new Promise(() => {}), done: () => false }, async () => {
    const first = r.run('t_long');
    await new Promise((res) => setImmediate(res));
    assert.deepEqual(r.current(), { skill: 't_long', args: {} });
    const second = r.run('t_long');
    assert.equal((await first).reason, 'replaced');
    await new Promise((res) => setImmediate(res));
    await r.stop();
    assert.equal((await second).reason, 'stopped');
    assert.equal(r.current(), null);
  });
});

test('dying during a skill is reported as died, and a reflex taking over as interrupted', async () => {
  const bot = fakeBot();
  await withSkill('t_die', { ...base, run: async () => { bot.emit('death'); } }, async () => {
    assert.equal((await createRunner({ bot, actions: fakeActions(bot) }).run('t_die')).reason, 'died');
  });
  const bot2 = fakeBot();
  await withSkill('t_reflex', { ...base, run: async () => { bot2.interrupt_code = true; }, done: () => false }, async () => {
    const res = await createRunner({ bot: bot2, actions: fakeActions(bot2) }).run('t_reflex');
    assert.equal(res.reason, 'interrupted');
  });
  // The game decides: cut off just after the work was done still counts as finished.
  const bot3 = fakeBot();
  await withSkill('t_late', { ...base, run: async () => { bot3.interrupt_code = true; }, done: () => true }, async () => {
    assert.equal((await createRunner({ bot: bot3, actions: fakeActions(bot3) }).run('t_late')).ok, true);
  });
});

test('every skill has the whole contract', () => {
  const names = Object.keys(SKILLS);
  assert.ok(names.length >= 10 && names.length <= 55, names.join(', ')); // a short list keeps the Planner's prompt small
  for (const [name, s] of Object.entries(SKILLS)) {
    for (const k of ['description', 'args', 'timeout_s', 'retry_when', 'needs', 'run', 'done']) assert.ok(s[k] != null, `${name} lacks ${k}`);
    assert.ok(s.timeout_s > 0 && s.timeout_s <= 1800, `${name} timeout`);
  }
  assert.equal(describeSkills().length, names.length);
  assert.deepEqual(inventoryChange({ a: 2, b: 1 }, { a: 1, c: 4 }), { gained: { c: 4 }, lost: { a: 1, b: 1 } });
});

test('so many pieces are crafted as were asked for, rounded up to whole recipes', async () => {
  const { batches } = await import('./skills.js'); assert.deepEqual([batches(20, 4), batches(120, 6), batches(1, 4), batches(undefined, 4), batches(5, 4), batches(3, 1), batches(16, undefined)], [5, 20, 1, 1, 2, 3, 16]);
});
