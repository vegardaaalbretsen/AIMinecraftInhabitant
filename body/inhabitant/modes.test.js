import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MODES } from './modes.js';

test('every Mindcraft mode is classified, and every choice is off', () => {
  const src = readFileSync(new URL('../src/agent/modes.js', import.meta.url), 'utf8');
  const listed = [...src.matchAll(/^\s{8}name: '(\w+)'/gm)].map((m) => m[1]);
  assert.ok(listed.length >= 12);
  assert.deepEqual([...listed].sort(), Object.keys(MODES).sort());
  for (const m of ['hunting', 'item_collecting', 'torch_placing', 'aggression', 'cheat', 'elbow_room', 'door_closing', 'cowardice']) assert.equal(MODES[m], false, m);
  for (const m of ['self_preservation', 'unstuck', 'self_defense']) assert.equal(MODES[m], true, m);
});

test('the body never uses Mindcraft\'s Agent, prompter or hello message', () => {
  const src = readFileSync(new URL('./body.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /from '\.\.\/src\/agent\/agent\.js'|prompter\.js|['"`]\/skin/);
  assert.match(src, /narrate_behavior: false/);
  assert.match(src, /allow_insecure_coding: false/);
});
