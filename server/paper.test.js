import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parseProperties, mergeProperties, wantedProperties, applyAntiXray, readAntiXray, eulaAccepted } from './paper.js';
import { loadConfig } from '../config/load.js';

const config = loadConfig();

test('merging properties keeps comments and order, and adds missing keys', () => {
  const text = '#Minecraft server properties\nmotd=hi\nonline-mode=true\n';
  const out = mergeProperties(text, { 'online-mode': 'false', 'server-ip': '127.0.0.1' });
  assert.equal(out, '#Minecraft server properties\nmotd=hi\nonline-mode=false\nserver-ip=127.0.0.1\n');
  assert.equal(parseProperties(out).get('server-ip'), '127.0.0.1');
});

test('the configured server only listens on this computer and keeps the plan settings', () => {
  const p = config.server.properties;
  assert.equal(p['server-ip'], '127.0.0.1');
  assert.equal(p['online-mode'], 'false');
  assert.equal(p['spawn-protection'], '0');
  assert.equal(p['allow-flight'], 'true');
  assert.equal(p['pause-when-empty-seconds'], '60');
  assert.equal(config.server.gamerules.players_sleeping_percentage, '101');
  assert.equal(config.server.gamerules.mob_griefing, 'false');
  assert.equal(config.server.anti_xray['engine-mode'], 1);
  assert.ok(config.server.anti_xray['max-block-height'] > 64);
});

test('each life gets its own ports and keeps its RCON password', () => {
  const life = config.lives.test;
  const v = wantedProperties(config.server, life, new Map([['rcon.password', 'kept']]));
  assert.equal(v['server-port'], String(life.port));
  assert.equal(v['rcon.password'], 'kept');
  assert.match(wantedProperties(config.server, life, new Map())['rcon.password'], /^[0-9a-f]{48}$/);
  const ports = Object.values(config.lives).filter((l) => !l.world).flatMap((l) => [l.port, l.rcon_port]);
  assert.equal(new Set(ports).size, ports.length);
});

test('anti-xray is set inside Paper\'s own file without touching the rest', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'paper-'));
  mkdirSync(path.join(dir, 'config'));
  const yml = '# comment kept\n_version: 31\nanticheat:\n  anti-xray:\n    enabled: false\n    engine-mode: 1\n    max-block-height: 64\n  obfuscation:\n    items: {}\n';
  writeFileSync(path.join(dir, 'config', 'paper-world-defaults.yml'), yml);
  const life = { dir };
  assert.equal(applyAntiXray(config.server, life), true);
  assert.deepEqual(readAntiXray(life), { enabled: true, 'engine-mode': 1, 'max-block-height': 320 });
  const after = readFileSync(path.join(dir, 'config', 'paper-world-defaults.yml'), 'utf8');
  assert.match(after, /# comment kept/);
  assert.match(after, /_version: 31/);
  assert.equal(applyAntiXray(config.server, life), false);
});

test('the EULA is never accepted by the scripts', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'eula-'));
  assert.equal(eulaAccepted({ dir }), false);
  assert.match(readFileSync(path.join(dir, 'eula.txt'), 'utf8'), /^eula=false$/m);
  assert.equal(eulaAccepted({ dir }), false);
});

test('a guest life joins its host world\'s server and keeps its own data', async () => {
  const { lifeConfig } = await import('../config/load.js');
  const c = { lives: { home: { port: 1, rcon_port: 2, bot_name: 'H' }, guest: { world: 'home', bot_name: 'G' } } };
  const g = lifeConfig(c, 'guest');
  assert.equal(g.port, 1);
  assert.equal(g.rcon_port, 2);
  assert.equal(g.guest, true);
  assert.equal(path.basename(g.dir), 'home');
  assert.equal(path.basename(g.dataDir), 'guest');
  assert.throws(() => lifeConfig({ lives: { a: { world: 'b' }, b: { world: 'a' } } }, 'a'));
});
