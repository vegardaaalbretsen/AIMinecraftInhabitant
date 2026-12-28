// Talking, against a fake body and a fake model: no Minecraft, no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventLog } from './log.js';
import { Mind, missed } from './mind.js';
import { Memory } from './memory.js';
import { Talker } from './talker.js';
import { FakeBody } from './fake_body.js';
import { sleepsSoon, addressed, offVoice, untrue, oversteps, command } from './talk.js';
import { tallies } from './own.js';
import { promises, outcome, trust, openRequests } from './promises.js';

const SHEET = '- **Name:** Testa\n- **Birth seed:** 5';
const line = (over = {}) => ({ about: 'talk', event_ids: [], request: null, offer: null, learned: null, reply: 'Morning.', ...over });
async function until(cond, ms = 3000) { const t0 = Date.now(); while (!cond()) { if (Date.now() - t0 > ms) throw new Error('timed out waiting'); await new Promise((r) => setTimeout(r, 5)); } }

function talker(replies, { kin = [] } = {}) {
  let clock = { mc_day: 3, mc_time: 1000, x: 0, y: 64, z: 0, dimension: 'overworld' };
  const log = new EventLog(':memory:', { lifeId: 't', where: () => clock }); const memory = new Memory({ log, seed: 5 });
  const said = []; const asked = []; const calls = [];
  const queue = { call: async (role, req) => { if (role === 'embedding') throw new Error('down'); calls.push(req); const r = replies[Math.min(calls.length, replies.length) - 1]; return { text: JSON.stringify(typeof r === 'function' ? r(log) : r) }; } };
  const t = new Talker({ log, memory, queue, character: { name: 'Testa', sheet: SHEET }, botName: 'TestaDev', kin, say: async (text, to) => { said.push([text, to]); }, now: () => 'You carry 5 bread.', where: () => clock, onRequest: (r) => asked.push(r) });
  const hear = (text, over = {}) => { const h = { from: 'Ann', text, private: false, distance: 4, ...over }; return t.hear(h, log.append({ source: 'body', kind: 'heard', details: h })); };
  return { log, memory, t, said, asked, calls, hear, at: (d) => { clock = { ...clock, ...d }; } };
}

test('it answers somebody near aloud and a private message in private, and writes it down first', async () => {
  const s = talker([line(), line({ reply: 'You again.' })]); await s.hear('hello'); await s.hear('hello', { private: true, distance: null });
  assert.deepEqual(s.said, [['Morning.', null], ['You again.', 'Ann']]);
  assert.equal(s.log.recent(1, 'said')[0].cause_id, s.log.recent(1, 'heard')[0].id);
});
test('a made-up number is sent back, and after three tries it does not remember', async () => {
  const s = talker([line({ about: 'now', reply: 'I have 40 bread.' }), line({ about: 'now', reply: 'I have 5 bread.' })]);
  await s.hear('how much bread?'); assert.equal(s.said[0][0], 'I have 5 bread.');
  const u = talker([line({ about: 'past', reply: 'I fought a warden once.' })]); await u.hear('ever fought?');
  assert.equal(u.calls.length, 3); assert.equal(u.said[0][0], 'I don\'t remember.'); assert.match(u.log.recent(1, 'said')[0].details.withheld.problem, /names no event/);
});
test('the past is told from the events it names', async () => {
  const s = talker([(log) => line({ about: 'past', event_ids: [log.recent(1, 'action_result')[0].id], reply: 'I dug 7 coal.' })]);
  s.log.append({ source: 'mind', kind: 'action_result', details: { ok: true, skill: 'collect', gained: { coal: 7 } } });
  await s.hear('how much coal did you dig?'); assert.equal(s.said[0][0], 'I dug 7 coal.');
});
test('a large request is taken down and passed on; the Talker itself never says yes or no', async () => {
  const request = { what: 'dig a tunnel', size: 'large' };
  const s = talker([line({ request, reply: 'I am not doing that.' }), line({ request, reply: 'I heard you. I will think about it.' })]);
  await s.hear('dig me a tunnel');
  assert.equal(s.said[0][0], 'I heard you. I will think about it.'); assert.equal(s.asked.length, 1); assert.equal(openRequests(s.log, 'large')[0].what, 'dig a tunnel');
});
test('a small request gets one answer, from whoever decides', async () => {
  const s = talker([line({ request: { what: 'give Ann 2 bread', size: 'small' }, reply: 'No bread for you.' })]);
  await s.hear('can I have 2 bread?'); assert.equal(s.said.length, 0); assert.equal(s.asked.length, 1);
  await s.hear('stop', {}); const n = s.asked.length; await s.t.hear({ from: 'Ann', text: 'stop', private: false }, s.log.append({ source: 'body', kind: 'heard', details: { from: 'Ann', text: 'stop' } }), { obeyed: true }); assert.equal(s.asked.length, n);
});
test('a question about the other one is for it; a line to the other one is not', async () => {
  const s = talker([line()], { kin: [{ name: 'Toto', called: 'Toto' }] });
  for (const l of ['Toto, come here', 'hi Toto!', 'come here, Toto']) await s.hear(l); assert.equal(s.said.length, 0);
  await s.hear('what do you think of Toto?'); assert.equal(s.said.length, 1);
});
test('asked about the other one, it is told whether they ever met', async () => {
  const s = talker([line()], { kin: [{ name: 'TotoDev', called: 'Toto' }] }); s.log.append({ source: 'mind', kind: 'person_met', details: { name: 'TotoDev' } });
  await s.hear('do you know Toto?'); assert.match(s.calls[0].messages[1].content, /Of Toto, who lives in this world too: you have seen them on 1 day\(s\), last on day 3, and you have never spoken/);
});
test('it does not announce what it has not decided, and a promise to sleep is kept by sleeping', async () => {
  const s = talker([line({ reply: 'Deal! Heading straight to the black bed.' }), line({ intends: 'go to bed', reply: 'Soon.' }), line({ reply: '', request: { what: 'go to sleep', size: 'small' } })]);
  await s.hear('okay, lets sleep it off!'); assert.equal(s.said.length, 0); assert.equal(s.asked[0].what, 'go to sleep');
  s.log.append({ source: 'mind', kind: 'promise_made', details: { by: 'self', to: 'Ann', what: 'sleep', shows: { kind: 'did', skill: 'sleep' }, due: 99999 } });
  const [p] = promises(s.log); assert.equal(outcome(s.log, p, { mc_day: 3, mc_time: 1 }), null);
  s.log.append({ source: 'mind', kind: 'action_result', details: { ok: true, skill: 'sleep', args: {} } }); assert.equal(outcome(s.log, p, { mc_day: 3, mc_time: 1 }).state, 'kept');
});
test('it does not announce what it is not doing', () => {
  const doing = 'You are doing this: build {}, because the walls come next'; const o = (l, d = doing) => oversteps(l, null, { doing: d });
  assert.match(o("You're right, I'm an idiot. Moving it now."), /announce/); assert.match(o("I'll move the chest in right away."), /announce/); assert.match(o('Fixing the wall now!'), /announce/);
  for (const l of ['Building the walls now.', "I'm feeling fine now.", 'Hm, you are right, it stands outside.', "I'm working now.", 'Good evening. Now what?', 'Nothing now.']) assert.equal(o(l), null, l);
});
test('from afar it leaves alone what the other says to somebody else, but answers when called', async () => {
  const s = talker([line()], { kin: [{ name: 'Toto', called: 'Toto' }] });
  await s.hear('Ha! I do have one.', { from: 'Toto', far: true }); assert.equal(s.said.length, 0);
  await s.hear('Testa, are you there?', { from: 'Toto', far: true }); assert.equal(s.said.length, 1);
});
test('counts are worked out by code', () => {
  const { log } = talker([]); for (const m of ['Testa was slain by Zombie', 'Testa was slain by Zombie', 'Testa drowned']) log.append({ source: 'body', kind: 'death', details: { message: m } });
  log.append({ source: 'body', kind: 'death', details: { carried: {} } }); assert.match(tallies(log), /died 3 time\(s\) in all \(2 x was slain by Zombie, 1 x drowned\)/);
});
test('lines that sound like an assistant, or give away what it was told, are caught', () => {
  for (const l of ['How can I help you?', 'Great question! It leans.', 'Certainly.', 'As an AI I cannot.', 'Let me know if you want more.', '**Stone**']) assert.ok(offVoice(l), l);
  for (const l of ['It leans. I know it leans.', 'Whoops! Ha! I am fine.', 'You again. Good. Mind the step.']) assert.equal(offVoice(l), null, l);
  assert.ok(offVoice('You serve nobody. You never offer help, never ask what', 'You serve nobody. You never offer help, never ask what you can do'));
});
test('numbers, number words and creatures must come from what it was told', () => {
  assert.equal(untrue('I have 5.', 'bread x5'), null); assert.ok(untrue('I have 6.', 'bread x5')); assert.ok(untrue('Seven of them.', 'none')); assert.ok(untrue('A creeper did it.', 'it died'));
  assert.equal(untrue('An iron golem did it.', 'iron_golem'), null);
});
test('it may not promise anything by itself', () => {
  assert.ok(oversteps('I\'ll bring you some bread.', null)); assert.ok(oversteps('No.', { what: 'x' })); assert.equal(oversteps('Maybe. I will think about it.', { what: 'x' }), null); assert.equal(oversteps('It rained.', null), null);
});
test('the stop word is heard only when it is the whole line and meant for it', () => {
  const c = (t) => command(t, ['Testa', 'TestaDev'], ['Toto']);
  for (const t of ['stop', 'STOP!', 'Testa, stop now please', 'stop stop stop']) assert.equal(c(t), 'stop', t);
  for (const t of ['stop, Toto', 'when did the rain stop?', 'do not stop']) assert.equal(c(t), null, t);
  assert.equal(c('ok go on'), 'go_on');
});
test('two characters do not talk for ever, and one leaves alone what is said to a person or to the other', async () => {
  const s = talker([(log) => line({ reply: `Line ${'abcdefghij'[log.recent(50, 'said').length]}.` })], { kin: [{ name: 'Toto', called: 'Toto' }] });
  for (let i = 0; i < 9; i++) await s.hear(`and ${i}`, { from: 'Toto' });
  assert.equal(s.said.length, 4); await s.hear('Toto, hello'); assert.equal(s.said.length, 4);
});
test('it speaks first only now and then', async () => {
  const s = talker([line()]); const visit = Date.now() - 1000;
  await s.t.first('Ann', 'Ann has come by.', null, { visit }); assert.equal(s.t.first('Ann', 'Something else.', null, { visit }), null); assert.equal(s.said.length, 1);
});
test('what somebody tells it and promises it is kept as told, and a gift keeps that promise and moves trust', async () => {
  const s = talker([line({ learned: 'Ann says it snows in the north.', offer: { what: 'bring 3 coal', item: 'coal', count: 3, minutes: 10 } })]);
  await s.hear('it snows up north. I will bring you 3 coal'); const [p] = promises(s.log); const w = { mc_day: 3, mc_time: 2000 };
  assert.equal(s.memory.facts('person', 'Ann')[0].how, 'told'); assert.equal(outcome(s.log, p, w), null);
  s.log.append({ source: 'body', kind: 'received', details: { from: 'Ann', item: 'coal', count: 3 } });
  const o = outcome(s.log, p, w); assert.equal(o.state, 'kept'); s.log.append({ source: 'mind', kind: 'promise_kept', details: { promise_id: p.id, by: 'Ann', to: 'self' } });
  assert.equal(trust(s.log, 'Ann').level, 0.3); assert.equal(promises(s.log)[0].state, 'kept');
});
test('its own promise is kept by the game alone, broken by the clock, and lapses when they left', () => {
  const { log } = talker([]); const made = log.append({ source: 'mind', kind: 'promise_made', details: { by: 'self', to: 'Ann', what: 'give 2 bread', shows: { kind: 'gave', item: 'bread', count: 2 }, due: 3 * 24000 + 5000 } });
  const [p] = promises(log); const late = { mc_day: 3, mc_time: 6000 };
  assert.equal(outcome(log, p, { mc_day: 3, mc_time: 1 }), null); assert.equal(outcome(log, p, late).state, 'broken'); assert.equal(outcome(log, p, late, () => false).state, 'lapsed');
  log.append({ source: 'mind', kind: 'action_result', details: { ok: true, skill: 'give', args: { player: 'Bob', item: 'bread', count: 2 } } }); assert.equal(outcome(log, p, { mc_day: 3, mc_time: 1 }), null);
  log.append({ source: 'mind', kind: 'action_result', details: { ok: true, skill: 'give', args: { player: 'Ann', item: 'bread', count: 2 } } }); assert.equal(outcome(log, p, late).state, 'kept'); assert.equal(p.id, made);
});
test('what somebody missed is told from real events, at most three', () => {
  const { log } = talker([]); const from = log.append({ source: 'body', kind: 'person_left', details: { name: 'Ann' } });
  assert.equal(missed(log, from), null);
  for (const [kind, details] of [['death', { carried: {} }], ['death', { message: 'Testa fell' }], ['goal_finished', { goal: 'g' }], ['received', { from: 'Bob', item: 'coal' }], ['project_finished', { project: 'p' }]]) log.append({ source: 'mind', kind, details });
  const m = missed(log, from); assert.equal(m.ids.length, 3); assert.match(m.text, /Testa fell/);
});

// ---------------------------------------------------------------- with the whole mind

const SKILLS = [{ name: 'give', args: { player: 'string', item: 'string', count: 'number?' }, description: 'test', timeout_s: 5 }, { name: 'wander', args: {}, description: 'test', timeout_s: 5 }];
const fin = { kind: 'has_item', item: 'stuff', block: null, count: 3, x: null, y: null, z: null, radius: null };
const act = (skill, args = {}) => ({ step: 's', skill, args_json: JSON.stringify(args), why: 'because', then: [], impossible: null });
/** A mind whose log gets the body's events before it hears of them, as in life.js. */
function mind({ talk, decide, director, planner, skills }) {
  const log = new EventLog(':memory:', { lifeId: 't', where: () => ({ mc_day: 1, mc_time: 1000, x: 0, y: 64, z: 0, dimension: 'overworld' }) }); const body = new FakeBody({ skills }); const calls = [];
  const choice = { keep_goal: false, goal_id: null, goal: 'g1', reason: 'r1', gives_up: '', lasts: 'days', considered: [], other_goals: [], wants: [], requests: [], keep_plan: false, do_again: [], keep_design: false, design: null, plan: [{ what: 'p1', finish: fin }], meanwhile: null };
  const queue = { state: 'available', stats: () => ({}), call: async (role, req) => {
    const kind = req.response_format?.json_schema?.name ?? role; calls.push({ kind, req }); if (role === 'embedding') throw new Error('down');
    return { text: JSON.stringify(kind === 'talk' ? talk(req) : kind === 'favour' ? decide(req) : (role === 'director' || role === 'strategist') ? { ...choice, ...director?.(req) } : planner(req)) };
  } };
  const m = new Mind({ log, queue, body: body.link, character: { name: 'Testa', sheet: SHEET }, skills: SKILLS, timing: { plannerGapMs: 1, directorGapMs: 0, safeTickMs: 5, retryMs: 5, alertGapMs: 0 } }).start();
  const event = (kind, details) => { log.append({ source: 'body', kind, details, where: body.perception.where }); body.event(kind, details); };
  return { log, body, calls, m, event };
}
const wander = (ms) => ({ wander: async (a, b) => { const t0 = Date.now(); while (Date.now() - t0 < ms && !b.stopped) await new Promise((r) => setTimeout(r, 5)); return { ok: true }; } });

test('a favour it says yes to becomes a promise, comes before its project, and is kept when the game shows it', async () => {
  const s = mind({ skills: { ...wander(30), give: () => ({ ok: true }) },
    talk: (req) => (/You have decided to do it/.test(req.messages[1].content) ? line({ reply: 'Fine. Bread.' }) : line({ request: { what: 'give Ann 2 bread', size: 'small' }, reply: 'Heard you. I will think about it.' })),
    decide: () => ({ why: 'there is bread enough', answer: 'yes', terms: null, promise: { what: 'give Ann 2 bread', shows: 'gave', item: 'bread', count: 2, x: null, y: null, z: null, minutes: 5 } }),
    planner: (req) => (/# What Testa has promised and not yet done/.test(req.messages[1].content) ? act('give', { player: 'Ann', item: 'bread', count: 2 }) : act('wander', {})) });
  await until(() => s.m.state.action); s.event('person_near', { name: 'Ann', distance: 3 }); s.event('heard', { from: 'Ann', text: 'can I have 2 bread?', private: false, distance: 3 });
  await until(() => s.log.recent(1, 'promise_kept').length && s.body.said.some((x) => x.text === 'Fine. Bread.')); await s.m.stop();
  const k = s.log.recent(1000).map((e) => e.kind); assert.ok(k.indexOf('request_heard') < k.indexOf('request_answered') && k.indexOf('request_answered') < k.indexOf('promise_made') && k.indexOf('promise_made') < k.indexOf('promise_kept'));
});
test('a refusal is told with its real reason, and nothing is promised', async () => {
  const s = mind({ skills: wander(30), planner: () => act('wander', {}), decide: () => ({ why: 'it needs its bread for the climb', answer: 'no', terms: null, promise: null }),
    talk: (req) => (/The real reason: it needs its bread for the climb/.test(req.messages[1].content) ? line({ reply: 'No. I need it for the climb.' }) : line({ request: { what: 'give Ann bread', size: 'small' }, reply: 'Hm. Let me think.' })) });
  await until(() => s.m.state.action); s.event('person_near', { name: 'Ann' }); s.event('heard', { from: 'Ann', text: 'bread?', private: false, distance: 3 });
  await until(() => s.body.said.some((x) => /climb/.test(x.text))); await s.m.stop(); assert.equal(promises(s.log).length, 0);
});
test('a large request wakes the Director, who must answer it', async () => {
  let asked = 0; const s = mind({ skills: wander(20), planner: () => act('wander', {}), talk: (req) => (/You have decided not/.test(req.messages[1].content) ? line({ reply: 'No. Not now.' }) : line({ request: { what: 'dig a long tunnel', size: 'large' }, reply: 'Let me think about it.' })),
    director: (req) => { const id = req.messages[1].content.match(/- request (\d+)/)?.[1]; return id ? { keep_goal: true, keep_plan: true, plan: [], requests: ++asked > 1 ? [{ request_id: Number(id), answer: 'no', why: 'it is busy', terms: null, promise: null }] : [] } : {}; } });
  await until(() => s.m.state.action); s.event('person_near', { name: 'Ann' }); s.event('heard', { from: 'Ann', text: 'dig me a tunnel', private: false, distance: 3 });
  await until(() => s.body.said.some((x) => x.text === 'No. Not now.')); await s.m.stop(); assert.equal(s.log.recent(1, 'request_answered')[0].details.answer, 'no');
  assert.ok(s.log.recent(20, 'model_answer_invalid').some((e) => /answer to request/.test(e.details.problem)));
});
test('told to stop, the body stops at once and stands still until it is told to go on', async () => {
  const s = mind({ skills: wander(20), planner: () => act('wander', {}), talk: () => line({ reply: '' }), decide: () => ({}) });
  await until(() => s.m.state.action); s.event('heard', { from: 'Ann', text: 'Stop!', private: false, distance: 5 });
  await until(() => s.body.requests.some((r) => r.name === 'stop')); await new Promise((r) => setTimeout(r, 60));
  const n = () => s.body.requests.filter((r) => r.name === 'do_skill').length; const before = n(); await new Promise((r) => setTimeout(r, 80)); assert.equal(n(), before);
  s.event('heard', { from: 'Ann', text: 'go on', private: false, distance: 5 }); await until(() => n() > before); await s.m.stop();
});

test('speaking of sleep as part of a goal is no announcement; going to bed now is', () => {
  for (const l of ['Finish the hut walls and roof, get the bed inside, and sleep safe. After that, a food chest so I stop running on fumes!', 'Right now it is getting that bed safely inside the hut. After that, I want a chest full of food.', 'I will get to the bed soon.', 'One day I will sleep under a roof of my own.']) assert.equal(oversteps(l, null, { doing: 'wait' }), null, l);
  for (const l of ['I am heading to bed.', 'Going to sleep now!', 'Off to my black bed.', "I'll sleep right here."]) assert.match(oversteps(l, null, { doing: 'quarry' }) ?? '', /not going to bed/, l);
});

test('whoever has no bed does not say it sleeps, but may say that it cannot, and may ask', () => {
  for (const l of ['Toto, I am sleeping. The night is yours.', 'Smelting copper. Sleep when it is done.', "I'll sleep soon."]) assert.ok(sleepsSoon(l), l);
  for (const l of ['No sleep yet.', 'I cannot sleep without a bed.', "I'm not sleeping tonight.", 'Are you sleeping or staying up?', 'I will sleep once I have a bed.', 'I need wool before I sleep.', 'I am closing in for the dark.']) assert.ok(!sleepsSoon(l), l);
});

test('a line is for whom it calls by name, not for whom it speaks about', () => {
  const n = ['Vegard', 'Frida', 'Toto', 'VegardAaAlb']; const is = (l, ...who) => assert.deepEqual(addressed(l, n).sort(), who.sort(), l);
  is('Toto, come here', 'Toto'); is('hi Toto!', 'Toto'); is('whats going on, frida?', 'Frida'); is('vegard what are you doing', 'Vegard'); is('frida, will you get enough wool for vegard aswell, or just yourself?', 'Frida'); is('Vegard and Frida, look at this', 'Vegard', 'Frida'); is('vegard can you come', 'Vegard');
  is('Frida is hunting sheep. I am not.'); is("Frida's house is small"); is('what do you think of Toto?'); is('You are close. I am working.'); is('VegardAaAlb, fine.', 'VegardAaAlb'); is('it is not standing there,vegard', 'Vegard');
});
test('with others in the world it names whom it speaks to, and leaves alone what is said to somebody else or to nobody by name', async () => {
  const s = talker([line({ reply: 'Fine, I am moving.' })], { kin: [{ name: 'Toto', called: 'Toto' }, { name: 'Ola', called: 'Ola' }] }); s.t.online = () => ['Toto', 'Ola', 'Ann'];
  await s.hear('You are close. I am working.', { from: 'Toto' }); await s.hear('Ola, stand still.', { from: 'Toto' }); await s.hear('Toto, are you there?', { from: 'Ann' }); assert.equal(s.said.length, 0);
  await s.hear('Testa, are you there?', { from: 'Toto' }); assert.equal(s.log.recent(1, 'said')[0].details.text, 'Toto, Fine, I am moving.');
  assert.match(s.t.lines('Toto').join('\n'), /Toto \(to nobody by name\): You are close[\s\S]*Toto \(to Ola, not to you\): Ola, stand still[\s\S]*Toto: Testa, are you there/);
});
