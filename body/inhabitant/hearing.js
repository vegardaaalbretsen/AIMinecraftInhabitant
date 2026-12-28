// Ears and a mouth (phase 04). It hears what is said close by, and a private message from anywhere, as a letter from
// afar. It notices who comes near and who leaves. What it says itself comes from the mind only, through say().
import Vec3 from 'vec3';
import { dist } from './helpers.js';
import { seenPlayer } from './social.js';

export const HEARS = 32;      // blocks: as far as a voice in the open air carries
const NEAR = 24;              // blocks: somebody this near and in sight has come to it
const GONE_MS = 20_000;       // out of reach for this long, they have left
const LONGEST = 240;          // characters in one line of chat
const NAME = /^\w{1,16}$/;

/** What a player_chat packet says, or null when it is no speech of a player to it or to all. */
export function spoken(data, formats) {
  const kind = String(formats?.[data?.type?.chatType ?? data?.type]?.name ?? '').replace('minecraft:', '');
  if (kind !== 'chat' && kind !== 'msg_command_incoming') return null;
  const from = plain(data.senderName); const text = String(data.plainMessage ?? plain(data.formattedMessage)).replace(/\s+/g, ' ').trim().slice(0, 256);
  return from && text ? { from, text, private: kind !== 'chat' } : null;
}

/** The text of a chat component as it comes over the wire: JSON, a string or an object. */
function plain(c) {
  if (c == null) return '';
  if (typeof c === 'string') { try { return plain(JSON.parse(c)); } catch { return c; } }
  if (typeof c !== 'object') return String(c);
  if (Array.isArray(c)) return c.map(plain).join('');
  return `${c.text ?? c[''] ?? ''}${(c.extra ?? []).map(plain).join('')}`;
}

/** The block somebody close by looks at: anybody beside them could see which. */
export function lookedAt(bot, entity) {
  const { position, yaw, pitch } = entity ?? {};
  if (!position || !Number.isFinite(yaw) || !Number.isFinite(pitch)) return null;
  let b = null;
  try { b = bot.world.raycast(position.offset(0, 1.62, 0), new Vec3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)), 16); } catch { /* not loaded */ }
  return b?.position ? { block: b.name, x: b.position.x, y: b.position.y, z: b.position.z } : null;
}

/** Whether a line in chat said far away still reaches it: when it is called by name, or when another like itself speaks. */
export const calls = (s, { names = [], kin = [] } = {}) => kin.includes(s.from) || names.some((n) => new RegExp(`\\b${n}\\b`, 'i').test(s.text));

export function installHearing(bot, emit, hears = {}) {
  bot._client.on('playerChat', (data) => {
    const s = spoken(data, bot.registry.chatFormattingById);
    if (!s || s.from === bot.username) return;
    const e = bot.players[s.from]?.entity; const far = e && bot.entity ? Math.round(dist(bot, e.position)) : null;
    const away = far == null || far > HEARS;
    if (!s.private && away && !calls(s, hears)) return; // said too far away, and not to it
    const at = far != null && far <= HEARS ? lookedAt(bot, e) : null;
    // how far off somebody is shows only to the eye: through rock a line in the chat tells nothing of where it comes from
    emit('heard', { ...s, distance: far != null && seenPlayer(bot, s.from) ? far : null, ...(away && !s.private ? { far: true } : {}), ...(at ? { looking_at: at } : {}) });
  });

  const here = new Map(); // name -> when last near, and where it was seen last
  const timer = setInterval(() => {
    if (!bot.entity) return;
    const now = Date.now();
    for (const name of Object.keys(bot.players)) {
      const e = bot.players[name]?.entity; if (!e || e === bot.entity) continue;
      const d = dist(bot, e.position);
      const seen = seenPlayer(bot, name); const spot = () => ({ now, x: Math.round(e.position.x), y: Math.round(e.position.y), z: Math.round(e.position.z) });
      if (here.has(name)) { if (seen) here.set(name, spot()); else if (d <= HEARS) here.get(name).now = now; } else if (d <= NEAR && seen) { here.set(name, spot()); emit('person_near', { name, distance: Math.round(d) }); }
    }
    for (const [name, { now: at, ...last }] of here) if (now - at > GONE_MS) { here.delete(name); emit('person_left', { name, ...last }); }
  }, 1000);
  bot.once('end', () => clearInterval(timer));
}

/** The only commands the body ever types are none: a private message is the game's own way to speak to one player. */
export function speech(text, to = null) {
  const line = String(text ?? '').replace(/[\r\n\u00a7]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\/+/, '');
  if (!line) return null;
  if (to != null && !NAME.test(to)) return null;
  const head = to == null ? '' : `/tell ${to} `;
  return `${head}${line.slice(0, LONGEST - head.length)}`;
}
