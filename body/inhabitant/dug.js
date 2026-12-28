// One event of our own for a block it has broken: 'blockDug', with the block as it was.
//
// Mineflayer's own `diggingCompleted` carries what is there afterwards, which is air, and all who listen to it are
// thrown out at every death. Whoever asked it "was that stone?" always heard no: no hole was ever remembered, and
// nobody was told what digging by hand costs.
export function installDug(bot) {
  const dig = bot.dig.bind(bot);
  bot.dig = async (block, ...rest) => {
    const was = block; const r = await dig(block, ...rest);
    const now = bot.blockAt?.(was.position, false); if (!now || now.type !== was.type) bot.emit('blockDug', was);
    return r;
  };
}
