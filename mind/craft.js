// What somebody knows of how things are done: what it knew from the beginning (characters/<id>.knows.md), and what others
// have taught it since. It is knowledge to use, never a wish: it says how, and never what (rule 1).
const MOST = 30;

/** Everything it knows how to do, or null. @param {any} log @param {{knows?:string|null}} character @param {(n:string)=>string} [called] */
export function craftOf(log, character, called = (n) => n) {
  const rows = log.db.prepare("SELECT mc_day, details FROM events WHERE kind = 'taught' ORDER BY id DESC LIMIT ?").all(MOST).reverse().map((r) => ({ ...r, ...JSON.parse(r.details) }));
  const seen = new Set(); const told = rows.filter((r) => r.how && !seen.has(r.how) && seen.add(r.how));
  return [character?.knows, told.length ? `**Learned from others.** What somebody has explained, in the words it kept:\n${told.map((r) => `- ${called(r.from)}, day ${r.mc_day ?? '?'}: ${r.how}`).join('\n')}` : null].filter(Boolean).join('\n\n') || null;
}

/** What somebody is good at, as those who live with them know: the headings of what they know, not what is under them. */
export const goodAt = (character) => [...String((character && 'own_knows' in character ? character.own_knows : character?.knows) ?? '').matchAll(/^\*\*(.+?)\.?\*\*/gm)].map((m) => m[1].toLowerCase());

/** Who could be asked how something is done, or null. @param {{called:string, good_at?:string[]}[]} kin */
export const teachers = (kin) => { const l = kin.filter((k) => k.good_at?.length); return l.length ? l.map((k) => `${k.called} knows a great deal about how things are built and made: ${k.good_at.join(', ')}. ${k.called} can be asked how something is done, over the chat, and what is explained stays known.`).join(' ') : null; };

export const knowsWords = (s) => `${s.knows ? `# What ${s.name} knows of how things are done\nIt says how, never what: that is ${s.name}'s own to want.\n${s.knows}\n\n` : ''}${s.teachers ? `# Who knows more\n${s.teachers}\n\n` : ''}`;
