// What it sees inside a chest. Each time a container opens and closes, the body reports what was in it, so the mind
// can remember its chests and notice when something is gone. It reads only the window a player would see.
const KINDS = /chest|barrel|shulker_box/;

const contents = (win) => {
  const c = {};
  for (const it of win.containerItems?.() ?? []) c[it.name] = (c[it.name] ?? 0) + it.count;
  return c;
};

/** Wraps bot.openContainer (also bot.openChest), which Mindcraft's chest skills use. */
export function installContainerWatch(bot, emit) {
  const open = bot.openContainer.bind(bot);
  const wrapped = async (target, ...rest) => {
    const win = await open(target, ...rest);
    const block = target?.position ? target : null;
    if (!block || !KINDS.test(block.name)) return win;
    const where = { block: block.name, x: block.position.x, y: block.position.y, z: block.position.z };
    await new Promise((r) => setTimeout(r, 250)); // the slots arrive just after the window
    emit('container_seen', { ...where, when: 'opened', contents: contents(win) });
    // Mineflayer emits windowClose on the bot whoever closes it; the window's own 'close' only when the server does
    let reported = false;
    const closed = (w) => {
      if (w !== win || reported) return;
      reported = true;
      bot.removeListener('windowClose', closed);
      emit('container_seen', { ...where, when: 'closed', contents: contents(win) });
    };
    bot.on('windowClose', closed);
    win.once('close', () => closed(win));
    return win;
  };
  bot.openContainer = wrapped;
  bot.openChest = wrapped;
}

/** The chest at x y z when one is named, else those it knows of round about, nearest first. */
export const chestsFor = (bot, a, skills) => {
  if (!Number.isFinite(a.x)) return skills.nearbyChests(bot, 16, 8);
  const b = bot.blockAt(new (bot.entity.position.constructor)(a.x, a.y, a.z)); return b && KINDS.test(b.name) && (bot.inhabitant?.known?.(b) ?? true) ? [b] : [];
};
export const noChest = (a) => (Number.isFinite(a.x) ? `a chest or barrel it has seen at ${a.x} ${a.y} ${a.z}` : 'a chest or barrel it knows of within 16 blocks');

export const CONTAINER_SKILLS = {
  look_in: {
    description: 'Open a chest or barrel it has seen at x y z, look at what is inside, and close it. Takes nothing.',
    args: { x: 'number', y: 'number', z: 'number' },
    timeout_s: 60, retry_when: [],
    needs: (bot, a) => {
      const b = bot.blockAt(new (bot.entity.position.constructor)(a.x, a.y, a.z));
      if (!b || !KINDS.test(b.name)) return [`a chest or barrel at ${a.x} ${a.y} ${a.z}`];
      return bot.inhabitant?.known?.(b) ? [] : [`to have seen the ${b.name} at ${a.x} ${a.y} ${a.z}`];
    },
    run: async (bot, a) => {
      const { goToPosition, chestBlocker, log } = await import('../src/agent/library/skills.js');
      const b = bot.blockAt(new (bot.entity.position.constructor)(a.x, a.y, a.z));
      if (bot.entity.position.distanceTo(b.position) > 4) await goToPosition(bot, a.x, a.y, a.z, 2);
      if (bot.interrupt_code) return;
      const lid = chestBlocker(bot, b); if (lid) { log(bot, `The ${b.name} cannot be opened: the ${lid.name} on top of it, at ${a.x} ${a.y + 1} ${a.z}, keeps it shut.`); return; }
      let win; try { win = await bot.openContainer(b); } catch { log(bot, `The ${b.name} at ${a.x} ${a.y} ${a.z} did not open.`); return; }
      a._seen = contents(win);
      await new Promise((r) => setTimeout(r, 300));
      bot.closeWindow(win);
      return { contents: a._seen };
    },
    done: (bot, a) => !!a._seen,
  },
};
