// The Talker: hears, answers and now and then speaks first. It cannot act. A request it hears is written down and
// passed on; the answer comes from the Planner or the Director, and the Talker only puts it into words.
import { craftOf, teachers } from './craft.js';
import { gather } from './answer.js';
import { eventLine } from './nightshift.js';
import { parseAnswer } from './prompts.js';
import { sleepsSoon, addressed, TALK_SCHEMA, talkMessages, offVoice, untrue, oversteps } from './talk.js';
import { trust, promises, describePromise } from './promises.js';
import { whyWords } from './why.js';
import { CLAIMS_SCHEMA, claimMessages, falseIn, idle } from './truth.js';

const TRIES = 3;
const LINES = 14;               // how much of a conversation it has in mind
const KIN_CALLED = 8;           // ... when it is called by name, so that chatter does not use up what a real question needs
const KIN_LINES = 4;            // answers to another like itself ...
const KIN_MS = 480_000;         // ... in this long: they would otherwise go on for ever
const FIRST_PER_VISIT = 3;      // lines of its own accord while somebody is there
const FIRST_GAP_MS = 60_000;
const EMBED_MS = 350;
const PARTED_MS = 600_000;    // half a day: somebody who has said good night has said it
const cut = (s, n) => (s.length > n ? `${s.slice(0, n)}...` : s);

export class Talker {
  /**
   * @param {{log:any, memory:any, queue:any, character:{name:string, sheet:string}, botName?:string|null, kin?:{name:string, called:string}[],
   *          say:(text:string, to:string|null) => Promise<any>, now:() => string|Promise<string>, where:() => object|null, onRequest:(r:object) => void}} o
   */
  constructor({ log, memory, queue, character, botName = null, kin = [], say, now, where, onRequest, online = () => null }) {
    Object.assign(this, { log, memory, queue, character, kin, say, now, where, onRequest, online });
    this.names = [...new Set([character.name, botName].filter(Boolean))];
    this.work = Promise.resolve(); // one line at a time, so that an answer never comes before what it answers
    this.waiting = 0;
  }

  isKin(name) { return this.kin.some((k) => k.name === name); }
  /** What somebody is called: a body may join the game under a longer name. */
  called(name) {
    const kin = this.kin.find((k) => k.name === name); if (kin) return kin.called;
    // a visitor may join under a name that begins like that of somebody who lives here
    const like = [this.character.name, ...this.kin.map((k) => k.called)].find((n) => n && name?.toLowerCase().startsWith(n.toLowerCase()));
    return like ? `${name} (a visitor, not ${like === this.character.name ? 'you' : `the ${like} who lives here`})` : name;
  }
  /** Everybody a line could be meant for: who is here, who lives here, and who has spoken before. */
  #everybody() { return [...new Set([...this.names, ...this.kin.flatMap((k) => [k.name, k.called]), ...(this.online() ?? []), ...this.log.recent(80, 'heard').map((e) => e.details.from)])].filter(Boolean); }
  /** Whom a line somebody said calls by name; `me` when it is this one. */
  #calledIn(text, from) { const l = addressed(text, this.#everybody().filter((n) => n !== from)); return { me: l.some((n) => this.names.includes(n)), others: l.filter((n) => !this.names.includes(n)).map((n) => this.kin.find((k) => k.name === n)?.called ?? n) }; }
  /** Others besides the one it talks with, who hear the same chat. */
  #company(who) { return (this.online() ?? []).some((n) => n !== who && !this.names.includes(n)); }
  /** To whom somebody's line was said, for a transcript: nothing when it was said to this one. */
  #saidTo(d) { if (d.private) return ''; const c = this.#calledIn(d.text, d.from); return c.me ? '' : c.others.length ? ` (to ${[...new Set(c.others)].join(' and ')}, not to you)` : this.#company(d.from) ? ' (to nobody by name)' : ''; }
  #kinLines(name) { return this.log.recent(40, 'said').filter((e) => e.details.to_whom === name && Date.now() - Date.parse(e.real_time) < KIN_MS).length; }

  /** Somebody spoke. @param {{from:string, text:string, private:boolean, looking_at?:object}} h @param {number} id its event */
  hear(h, id, { obeyed = false } = {}) {
    const at = Date.now();
    if (!this.#forMe(h)) return this.work;
    return this.#next(async () => {
      const newer = this.log.recent(6, 'heard').some((e) => e.id > id && e.details.from === h.from && this.#forMe(e.details));
      if (newer) return; // they went on talking: the last line is answered, with all of them in view
      await this.#speak({ who: h.from, to: h.private ? h.from : null, heard: { ...h, id, obeyed }, at });
    });
  }

  /** Whether a line may be meant for it. The model still decides whether to answer. */
  #forMe(h) {
    if (h.private) return !this.isKin(h.from) || this.#kinLines(h.from) < KIN_LINES;
    const c = this.#calledIn(h.text, h.from);
    if (c.me) return !this.isKin(h.from) || this.#kinLines(h.from) < KIN_CALLED;
    if (c.others.length) return false; // everybody reads the chat: this one was said to somebody else
    if (this.isKin(h.from) && this.#company(h.from)) return false; // those who live here name whom they speak to, as #speak sees to
    const t = h.text.toLowerCase(); const mine = this.names.some((n) => new RegExp(`\\b${n}\\b`, 'i').test(t));
    if (mine) return !this.isKin(h.from) || this.#kinLines(h.from) < KIN_LINES;
    // said to the other one: "Toto, come here" or "hi Toto", but not "what do you think of Toto?"
    if (this.kin.some((k) => [k.name, k.called].some((n) => new RegExp(`^((hey|hi|hello|ok|okay|and|so)\\W+)*${n}\\b|,\\s*${n}\\W*$`, 'i').test(t)))) return false;
    if (!this.isKin(h.from)) return true;
    // far away it hears the other talk with people it cannot hear: only what carries on their own talk is for it
    if (h.far && !this.log.recent(12, 'said').some((e) => e.details.to_whom === h.from && Date.now() - Date.parse(e.real_time) < 90_000)) return false;
    // what the other says to a person standing there is not for it
    const people = this.log.recent(10, 'heard').some((e) => !this.isKin(e.details.from) && Date.now() - Date.parse(e.real_time) < 60_000);
    return !people && this.#kinLines(h.from) < KIN_LINES;
  }

  /** It has chosen to ask somebody for something. Resolves to the event of the line it said, or null. */
  ask(name, what, cause) {
    return this.#next(() => this.#speak({ who: name, to: null, cause, must: true, decided: true, request: false,
      occasion: `You have decided to ask ${this.called(name)} for this: ${what}\nAsk it now, in your own voice. Begin with their name, for everybody reads the chat. Say exactly what and how much, and where you are, in numbers, if they would have to come or bring something. They are free to say no. about is talk, event_ids is [] and request is null.` }));
  }

  /** The answer to a request, from whoever decides, in its own words. */
  tell(r, decision, cause) {
    const said = { yes: 'You have decided to do it', no: 'You have decided not to do it', bargain: 'You will do it only on terms' }[decision.answer];
    return this.#next(() => this.#speak({ who: r.from, to: r.private ? r.from : null, cause, must: true, decided: true, request: false,
      occasion: `${this.called(r.from)} asked: ${r.what}. ${said}. The real reason: ${decision.why}${decision.terms ? ` Your terms: ${decision.terms}` : ''}${decision.promise?.what ? ` What you will do: ${decision.promise.what}` : ''}\nTell ${this.called(r.from)} so, with the reason. event_ids is [] and request is null.` }));
  }

  /** Something it might speak of unasked. Rare, by count and not by a model's judgement. */
  first(name, occasion, cause = null, { visit = 0, memories = null } = {}) {
    const said = this.log.recent(60, 'said').filter((e) => e.details.first && e.details.to_whom === name && Date.parse(e.real_time) >= visit);
    const cap = this.isKin(name) ? 1 : FIRST_PER_VISIT;
    if (said.length >= cap || (said.length && Date.now() - Date.parse(said.at(-1).real_time) < FIRST_GAP_MS)) return null;
    return this.#next(() => this.#speak({ who: name, to: null, cause, first: true, memories, request: false, occasion: `${occasion}\nSay a line about it to ${this.called(name)}, or leave reply empty if you would rather not. request is null.` }));
  }

  /** A line in the chat to another like itself, near or far. It may leave it. */
  write(name, occasion, cause = null) {
    const from = this.log.recent(1)[0]?.id ?? 0; // unless the other one wrote in the meantime: then it answers that
    return this.#next(() => (this.log.recent(20, 'heard').some((e) => e.id > from && e.details.from === name) ? null : this.#speak({ who: name, to: null, cause, first: true, request: false, occasion })));
  }
  /** What was said with anybody in the last minutes, for whoever chooses the actions: he hears it too. */
  lately(ms = 240_000) {
    const near = (e) => Date.now() - Date.parse(e.real_time) < ms;
    return [...this.log.recent(12, 'heard'), ...this.log.recent(12, 'said')].filter(near).sort((a, b) => a.id - b.id).slice(-8).map((e) => `- ${e.kind === 'heard' ? `${this.called(e.details.from)}${this.#saidTo(e.details)}` : `${this.character.name}, to ${this.called(e.details.to_whom)}`}: ${e.details.text}`).join('\n') || null;
  }
  /** When they last spoke, as a Minecraft day, or null. */
  spoke(name) { return this.log.db.prepare("SELECT MAX(mc_day) d FROM events WHERE (kind = 'heard' AND json_extract(details, '$.from') = ?) OR (kind = 'said' AND json_extract(details, '$.to_whom') = ?)").get(name, name).d; }
  /** Others spoken of in a line, and when it last saw them. */
  #spokenOf(text, who) {
    const seen = this.log.db.prepare("SELECT json_extract(details, '$.name') n, MAX(mc_day) d, COUNT(*) c FROM events WHERE kind = 'person_met' GROUP BY n").all();
    return this.kin.filter((k) => k.name !== who && [k.name, k.called].some((n) => new RegExp(`\\b${n}\\b`, 'i').test(text))).map((k) => { const s = seen.find((x) => x.n === k.name); const said = this.spoke(k.name); return `\nOf ${k.called}, who lives in this world too: ${s ? `you have seen them on ${s.c} day(s), last on day ${s.d}` : 'you have never seen them'}${said == null ? ', and you have never spoken' : `, and you last spoke on day ${said}. The last lines: ${this.lines(k.name, 4).join(' / ')}`}.`; }).join('');
  }

  /** At the end of a walk somebody was led on: about the place, whatever else was said before. */
  arrived(name, occasion, cause, memories) {
    return this.#next(() => this.#speak({ who: name, to: null, cause, memories, request: false, occasion: `${occasion} request is null.` }));
  }

  #next(f) {
    this.waiting++;
    const p = this.work.then(f).catch((e) => { if (e?.name !== 'ModelsUnavailableError' && e?.name !== 'BodyGoneError') try { this.log.append({ source: 'talker', kind: 'mind_error', details: { where: 'talker', message: String(e?.stack ?? e).slice(0, 1500) } }); } catch { /* the log is closed */ } }).finally(() => { this.waiting--; });
    this.work = p; return p;
  }

  /** The last lines between it and somebody, oldest first. */
  lines(who, n = LINES) {
    const all = [...this.log.recent(80, 'heard').filter((e) => e.details.from === who), ...this.log.recent(80, 'said').filter((e) => e.details.to === who || e.details.to_whom === who)].sort((a, b) => a.id - b.id).slice(-n);
    const day = this.where()?.mc_day;
    return all.map((e) => `${e.mc_day != null && e.mc_day !== day ? `(day ${e.mc_day}) ` : ''}${e.kind === 'heard' ? `${this.called(who)}${this.#saidTo(e.details)}` : 'You'}: ${e.details.text}`);
  }

  /** Who somebody is to it: trust with its grounds, promises, what they told it. */
  person(who) {
    const t = trust(this.log, who); const name = this.called(who); const w = this.where();
    const own = promises(this.log).filter((p) => p.by === who || p.to === who); const open = own.filter((p) => p.state === 'open'); const over = own.filter((p) => p.state !== 'open').slice(-4);
    const facts = this.memory ? this.memory.facts('person', who).filter((f) => f.how === 'told').slice(-6) : [];
    const asked = this.log.recent(60, 'request_answered').filter((e) => e.details.from === who).slice(-4);
    return [`You call them ${name}. ${this.isKin(who) ? 'They live in this world as you do.' : 'They come and go.'} How far you trust them: ${this.character.name} ${t.word} (${t.level}, from -1 to 1)${t.why.length ? `, because on ${t.why.slice(-4).map((x) => `day ${x.day} they ${x.text}`).join('; ')}` : ''}.`,
      ...(open.length || over.length ? [`Promises: ${[...over, ...open].map((p) => describePromise(p, w)).join('. ')}.`] : []),
      ...(asked.length ? [`Asked of you before: ${asked.map((e) => `"${e.details.what}": you said ${e.details.answer}, because ${e.details.why}${e.details.terms ? ` Terms: ${e.details.terms}` : ''}`).join(' ')}`] : []),
      ...(facts.length ? [`What they told you: ${facts.map((f) => f.value).join(' ')}`] : [])].join('\n');
  }

  async #speak({ who, to, heard = null, at = Date.now(), cause = null, occasion = null, first = false, must = false, decided = false, memories = null }) {
    if (heard && this.#allSaid(who, heard.text)) { this.log.append({ source: 'talker', kind: 'unsaid', details: { to_whom: who, first, must, why: 'nothing is left to say to that' }, cause_id: heard.id }); return null; }
    const lines = this.lines(who); const shown = new Map(); let told = memories?.text ?? '';
    for (const id of memories?.ids ?? []) shown.set(id, this.log.get(id));
    if (heard && this.memory) {
      const question = [...lines.slice(-3, -1), heard.text].join(' ');
      // memories that fit in sense and not only in words, if that is known at once; nobody waits for it
      const embedding = await Promise.race([this.queue.call('embedding', { input: [heard.text] }, { kind: 'embed' }).then((r) => r.vectors?.[0] ?? null, () => null), new Promise((r) => setTimeout(r, EMBED_MS, null))]);
      const m = gather(this.memory, question, { embedding, where: this.where(), events: 14, before: heard.id });
      const ids = (l) => `[${l.map((i) => `#${i}`).join(' ')}]`;
      for (const id of [...m.facts.map((f) => f.event_id), ...m.episodes.flatMap((e) => e.event_ids), ...m.diary.flatMap((l) => l.event_ids), ...m.events.map((e) => e.id)]) if (!shown.has(id)) shown.set(id, this.log.get(id));
      told = [...m.facts.slice(0, 8).map((f) => `- ${f.about} ${f.subject}, ${f.key} = ${JSON.stringify(f.value)} (${f.how} on day ${f.mc_day}) ${ids([f.event_id])}`), ...m.episodes.slice(0, 5).map((e) => `- day ${e.mc_day}: ${e.text} ${ids(e.event_ids)}`),
        ...m.diary.slice(0, 6).map((l) => `- your diary, day ${l.day}: ${l.text} ${ids(l.event_ids)}`), ...m.events.map((e) => cut(eventLine(e), 260))].join('\n');
    }
    let looked = null;
    if (heard?.looking_at) {
      const w = whyWords(this.log.db, heard.looking_at); const l = heard.looking_at;
      looked = `${l.block} at ${l.x} ${l.y} ${l.z}. ${w ? `You put it there yourself: ${w.text} [${w.ids.map((i) => `#${i}`).join(' ')}]` : 'You did not put it there, as far as you know.'}`;
      for (const id of w?.ids ?? []) shown.set(id, this.log.get(id));
    }
    const s = { name: this.character.name, sheet: this.character.sheet, knows: craftOf(this.log, this.character, (n) => this.called(n)), teachers: teachers(this.kin), who: this.called(who), now: await this.now(), person: this.person(who) + (heard ? this.#spokenOf(heard.text, who) : ''), memories: told, looked, lines, occasion, last: this.isKin(who) && this.#kinLines(who) >= KIN_CALLED - 1 };
    const messages = talkMessages(s); const hidden = `${messages[0].content} ${this.character.sheet.replace(/^\s+\d+\..*$/gm, '')}`;
    const around = [s.now, s.person, looked, lines.join('\n'), occasion].join('\n'); const from = heard?.id ?? cause;
    let a = null; let problem = null;
    for (let i = 0; i < TRIES; i++) {
      const res = await this.queue.call('talker', { messages: [...messages], temperature: 0.8, max_tokens: 700, response_format: { type: 'json_schema', json_schema: { name: 'talk', strict: true, schema: TALK_SCHEMA } } }, { event_id: from });
      try { a = parseAnswer(res.text); a.reply = String(a.reply ?? '').replace(/\s+/g, ' ').replace(/\s*[([]?#\d+[)\]]?/g, '').replace(/^"(.*)"$/, '$1').trim(); problem = null; } catch (e) { a = null; problem = `it was not usable (${e.message})`; }
      if (a?.reply && !(a.request && a.request.size !== 'large' && !heard?.obeyed)) problem = this.#wrong(a, shown, around, { hidden, decided });
      if (!problem && a?.reply && idle(a.reply, this.#everybody()) === 'parting' && this.#parted(who)) { a.reply = ''; break; } // once is enough
      if (!problem && a?.reply && !(a.request && a.request.size !== 'large' && !heard?.obeyed)) problem = await this.#untrue(a.reply, who, [s.now, s.person, looked ? `What ${this.called(who)} is looking at: ${looked}` : '', told ? `What ${this.character.name} remembers:\n${told}` : '', lines.length ? `Said in the chat before:\n${lines.join('\n')}` : '', s.knows ? `What ${this.character.name} knows of how things are done:\n${s.knows}` : '', occasion ? `Why ${this.character.name} speaks: ${occasion}` : ''].filter(Boolean).join('\n'), from);
      if (!problem) break;
      messages.push({ role: 'assistant', content: String(res.text ?? '') }, { role: 'user', content: `That line cannot be said: ${problem}. Answer again.` });
    }
    if (a?.request && (heard?.obeyed || !heard)) a.request = null; // the stop word has been obeyed already
    if (a?.request && a.request.size !== 'large') { a.reply = ''; problem = null; } // whoever decides answers in a moment
    let reply = a?.reply ?? ''; let withheld = null;
    if (problem) { withheld = { reply, problem }; reply = heard && (a?.about === 'past' || a?.about === 'unknown') ? 'I don\'t remember.' : heard && /\?\s*$/.test(heard.text) ? 'I can\'t say for sure.' : ''; }
    if (heard && a) this.#note(a, heard);
    if (!reply) { this.log.append({ source: 'talker', kind: 'unsaid', details: { to_whom: who, first, must, ...(withheld ? { withheld } : {}) }, cause_id: from }); return null; }
    // with more than two in the world a line without a name is for anybody: Frida answered what Vegard said to Toto
    const name = this.kin.find((k) => k.name === who)?.called ?? who;
    if (to == null && this.#company(who) && !addressed(reply, this.#everybody()).some((n) => n === who || n === name)) reply = `${name}, ${reply}`;
    // Record first, act second.
    const said = this.log.append({ source: 'talker', kind: 'said', details: { to, to_whom: who, text: reply, about: a?.about ?? null, event_ids: a?.about === 'past' && !withheld ? a.event_ids : [], first, ms: Date.now() - at, private: to != null, ...(withheld ? { withheld } : {}) }, cause_id: from });
    await this.say(reply, to);
    return said;
  }

  /** Whether it has taken leave of somebody already, not long ago. */
  #parted(who) { return this.log.recent(40, 'said').some((e) => e.details.to_whom === who && Date.now() - Date.parse(e.real_time) < PARTED_MS && idle(e.details.text, this.#everybody()) === 'parting'); }
  /** Whether a line leaves nothing to answer: good night, said again, or a nod. Two of them wished each other good night twenty times. */
  #allSaid(who, text) { if (!this.isKin(who)) return false; const k = idle(text, this.#everybody()); return k === 'nod' || (k === 'parting' && this.#parted(who)); }

  /** What in a line is not so, by a second look, or null. When nobody can look, it is said as it is. */
  async #untrue(reply, who, known, from) {
    if (idle(reply, this.#everybody())) return null; let claims;
    try { claims = parseAnswer((await this.queue.call('talker', { messages: claimMessages({ name: this.character.name, who: this.called(who), line: reply, known }), temperature: 0, max_tokens: 900, response_format: { type: 'json_schema', json_schema: { name: 'claims', strict: true, schema: CLAIMS_SCHEMA } } }, { event_id: from })).text).claims; } catch { return null; }
    const wrong = Array.isArray(claims) ? falseIn(claims, known) : null; if (wrong) this.log.append({ source: 'talker', kind: 'claim_checked', details: { to_whom: who, line: reply, wrong }, cause_id: from }); return wrong;
  }

  /** Why a line may not be said, or null. */
  #wrong(a, shown, around, { hidden, decided }) {
    const ids = Array.isArray(a.event_ids) ? a.event_ids : [];
    const missing = ids.find((id) => !shown.has(id)); if (missing !== undefined) return `event ${missing} is not among those you were shown`;
    if (a.about === 'past' && !ids.length && !decided) return 'it tells of the past, but names no event that shows it; name them, or say that you do not remember';
    if (around.split('\n').some((l) => l === `You: ${a.reply}` || (l.startsWith('You: ') && l.endsWith(`, ${a.reply}`)))) return 'you have said exactly that already';
    if (around.includes('You have no bed.') && sleepsSoon(a.reply)) return 'you have no bed, so you cannot sleep, tonight or any other time, before you have one';
    return offVoice(a.reply, hidden) ?? (decided ? null : oversteps(a.reply, a.request, { intends: a.intends, doing: around.split('\n')[0] })) ?? untrue(a.reply, `${around}\n${ids.map((id) => eventLine(shown.get(id))).join('\n')}\n${ids.length || ''}`);
  }

  /** What was heard, taken down: a request for whoever decides, a promise made to it, something it was told. */
  #note(a, heard) {
    const who = heard.from; const w = this.where();
    if (a.learned?.trim() && this.memory) this.memory.learn({ about: 'person', subject: who, key: `told it (event ${heard.id})`, value: a.learned.trim(), how: 'told', event_id: heard.id });
    if (a.how_to?.trim()) this.log.append({ source: 'talker', kind: 'taught', details: { from: who, how: a.how_to.trim().slice(0, 600) }, cause_id: heard.id });
    if (a.offer?.what?.trim()) {
      const minutes = a.offer.minutes > 0 ? a.offer.minutes : 60; const due = w?.mc_day == null ? null : w.mc_day * 24000 + (w.mc_time ?? 0) + minutes * 1200;
      // what the game cannot show is remembered as told, not as a promise that could be kept or broken
      if (a.offer.item && !/[^a-z0-9_]/.test(a.offer.item)) this.log.append({ source: 'talker', kind: 'promise_made', details: { by: who, to: 'self', what: a.offer.what.trim(), shows: { kind: 'gave', item: a.offer.item, count: a.offer.count >= 1 ? a.offer.count : 1 }, due }, cause_id: heard.id });
    }
    if (a.request?.what?.trim()) {
      const r = { from: who, what: a.request.what.trim(), size: a.request.size === 'large' ? 'large' : 'small', private: !!heard.private };
      this.onRequest({ id: this.log.append({ source: 'talker', kind: 'request_heard', details: r, cause_id: heard.id }), ...r });
    }
  }
}
