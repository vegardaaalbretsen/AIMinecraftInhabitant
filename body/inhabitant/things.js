// Reading what the game shows about things: names on items and creatures, text on signs, what an item frame holds.
// Everything here is what a player sees on screen: a name tag over a creature, the item in a frame, a sign's text.

/** Plain text from a text component, whatever form the server sent it in (string, JSON string, object, nbt). */
export function plainText(c) {
  if (c == null) return '';
  if (typeof c === 'string') {
    const t = c.trim();
    if (t.startsWith('{') || t.startsWith('[') || t.startsWith('"')) { try { return plainText(JSON.parse(t)); } catch { /* plain string */ } }
    return c;
  }
  if (Array.isArray(c)) return c.map(plainText).join('');
  if (typeof c === 'object') {
    if (c.type && 'value' in c) return plainText(c.value); // nbt
    return `${plainText(c.text ?? c[''] ?? '')}${Array.isArray(c.extra) ? c.extra.map(plainText).join('') : ''}`;
  }
  return String(c);
}

/** An entity's metadata value by its name in minecraft-data (for example 'item' or 'custom_name'). */
export function entityMeta(bot, e, key) {
  const keys = bot.registry.entitiesByName[e.name]?.metadataKeys;
  const i = keys ? keys.indexOf(key) : -1;
  return i < 0 ? undefined : e.metadata?.[i];
}

/** The name an entity carries from a name tag, or null. */
export function customNameOf(bot, e) {
  const v = entityMeta(bot, e, 'custom_name');
  if (v == null || v === false) return null;
  const t = plainText(v).trim();
  return t || null;
}

export const FRAMES = ['item_frame', 'glow_item_frame'];

/** The item name an item frame holds, or null when it is empty. */
export function frameItem(bot, e) {
  const v = entityMeta(bot, e, 'item');
  const id = v?.itemId ?? v?.blockId ?? null;
  if (id == null || id < 0 || (v.itemCount ?? v.present ?? 1) === 0) return null;
  return bot.registry.items[id]?.name ?? null;
}

/** The block space a hanging entity (an item frame) occupies. */
export const frameSpot = (e) => e.position.floored();

/** The item frames at a block space. */
export function framesAt(bot, x, y, z) {
  return Object.values(bot.entities).filter((e) => FRAMES.includes(e.name) && e.position && (() => { const p = frameSpot(e); return p.x === x && p.y === y && p.z === z; })());
}

export const isSign = (b) => !!b && /_sign$/.test(b.name);

/** The front lines of a sign, trimmed, without trailing empty lines. */
export function signLines(block) {
  let front = '';
  try { front = block.getSignText()[0] ?? ''; } catch { return []; }
  const lines = String(front).split('\n').map((l) => plainText(l).trim());
  while (lines.length && !lines[lines.length - 1]) lines.pop();
  return lines;
}

/** The name an item carries from an anvil, or null. */
export function itemName(it) {
  const n = it?.customName;
  if (n == null) return null;
  return plainText(n).trim() || null;
}
