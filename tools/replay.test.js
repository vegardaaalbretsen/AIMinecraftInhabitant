import { test } from 'node:test';
import assert from 'node:assert/strict';
import { effect, names, tasteOf, withSheet, withoutTaste } from './replay.js';
import { choiceMessages } from '../mind/prompts.js';

const input = { name: 'Nn', sheet: '- **Name:** Nn', trigger: 't', tastes: [{ thing: 'block:red_sand', text: 'strongly drawn to red sand' }, { thing: 'creature:bat', text: 'clearly put off by bat' }],
  memories: [{ mc_day: 1, text: 'It dug red sand.' }, { mc_day: 2, text: 'It slept.' }], diary: 'Day 2: I saw a bat. The red_sand was fine!', self: '- I like red sand.\n- I work.', goals: '- goal 4: x\n  Reason: red sand is good. It is near.',
  mood: { word: 'good', level: 0.3, why: ['it came across red sand for the first time', 'it slept'] }, needs: {}, perception: { where: {}, blocks: { red_sand: { count: 3, nearest: { x: 1, y: 2, z: 3, distance: 1 } } } }, deaths: [], home: null,
  recent: [{ kind: 'goal_set', details: { goal: 'red sand' } }, { kind: 'action_result', details: { gained: { red_sand: 1 } } }] };

test('a taste is removed everywhere it shows, and only there', () => {
  const x = withoutTaste(input, 'block:red_sand'); const said = choiceMessages(x)[1].content;
  assert.doesNotMatch(said.split('# What Nn perceives')[0], /red.sand/); assert.match(said, /bat/); assert.match(said, /I work/); assert.match(said, /It is near/);
  assert.match(said, /red_sand x3/, 'the thing itself is still there'); assert.equal(x.recent.length, 1); assert.equal(input.tastes.length, 2);
});
test('the taste taken away is the one the choice named', () => {
  assert.equal(tasteOf(input, { goal: 'go to the bats', reason: '' }), 'creature:bat'); assert.equal(tasteOf(input, { goal: 'x', reason: '' }), 'block:red_sand');
  assert.ok(!names('a combat', 'creature:bat'));
});
test('a sheet swap changes the sheet and nothing else', () => {
  const x = withSheet(input, { name: 'Oo', sheet: '- **Name:** Oo\nOo is loud.' }); assert.equal(x.sheet, '- **Name:** Nn\nNn is loud.'); assert.deepEqual({ ...x, sheet: 0 }, { ...input, sheet: 0 });
});
test('the effect and its interval: a real difference is clear, none is not', () => {
  let s = 1; const random = () => (s = (s * 16807) % 2147483647) / 2147483647; const l = (n, of) => Array.from({ length: of }, (_, i) => (i < n ? 1 : 0));
  const real = effect(Array.from({ length: 5 }, () => ({ a: l(8, 10), b: l(2, 10) })), 'a', 'b', random, 1000); assert.ok(real.low > 0.3 && Math.abs(real.effect - 0.6) < 1e-9);
  const none = effect(Array.from({ length: 5 }, () => ({ a: l(5, 10), b: l(5, 10) })), 'a', 'b', random, 1000); assert.ok(none.low < 0 && none.high > 0);
});
