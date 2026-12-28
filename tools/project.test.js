import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const exact = /^\d+\.\d+\.\d+$/;

test('every body dependency is pinned to an exact version', () => {
  const pkg = read('../body/package.json');
  for (const section of ['dependencies', 'devDependencies']) {
    for (const [name, version] of Object.entries(pkg[section])) {
      assert.match(version, exact, `${name}@${version} is not exact`);
    }
  }
});

test('every body patch names the version that is pinned', () => {
  const pkg = read('../body/package.json');
  const lock = read('../body/package-lock.json');
  for (const file of readdirSync(new URL('../body/patches/', import.meta.url))) {
    const m = file.match(/^(.+)\+(\d+\.\d+\.\d+)\.patch$/);
    assert.ok(m, `odd patch name ${file}`);
    const [, name, version] = m;
    const installed = lock.packages[`node_modules/${name}`]?.version;
    assert.equal(installed, version, `${file} does not match locked ${name}@${installed}`);
  }
  assert.match(pkg.scripts.postinstall, /--error-on-fail/);
});

test('model-written code stays off', async () => {
  const { default: settings } = await import('../body/settings.js');
  assert.equal(settings.allow_insecure_coding, false);
});

// Rule 1: no goal, example goal or favourite thing in anything a model reads. The examples in docs/PLAN.md are for people.
// This list holds the plan's examples and the usual "safe" goals; extend it when a new one turns up.
const GOAL_WORDS = /\b(sheep|pickaxe|swamp|diamond|dragon|house|home ?base|farm|village|castle|barn|cozy|tower|boss|achievement|explore|treasure|survive the night)\b/i;
test('model prompts name no goal and no favourite thing', () => {
  for (const f of ['../mind/prompts.js', '../mind/looking.js', '../mind/finish.js', '../mind/needs.js', '../mind/feelings.js', '../mind/goals.js', '../mind/dream.js', '../mind/instincts.js', '../mind/own.js', '../mind/nightshift.js', '../mind/answer.js', '../mind/talk.js', '../mind/talker.js', '../mind/promises.js', '../mind/strategist.js', '../mind/blows.js', '../mind/tries.js', '../mind/buildings.js', '../tools/temper.js', '../config/config.json', '../mind/mind.js', '../mind/plan.js', '../mind/drawing.js', '../mind/craft.js', '../body/inhabitant/build/design.js']) {
    const src = readFileSync(new URL(f, import.meta.url), 'utf8');
    const m = src.match(GOAL_WORDS);
    assert.equal(m, null, `${f} contains "${m?.[0]}"`);
  }
  // what a character knows says how things are done, never what to want
  const dir = new URL('../characters/', import.meta.url);
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.knows.md'))) assert.equal(readFileSync(new URL(f, dir), 'utf8').match(GOAL_WORDS), null, f);
});

test('the test designs never reach the mind (rule 1)', async () => {
  const { readdirSync, readFileSync } = await import('node:fs');
  const p = await import('node:path');
  const dir = p.join(p.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', 'mind');
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.js'))) {
    assert.ok(!/designs/.test(readFileSync(p.join(dir, f), 'utf8')), `mind/${f} mentions the test designs`);
  }
});
