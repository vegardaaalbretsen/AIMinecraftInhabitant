// "Could a player have noticed this?", in a small world of blocks with the game's own ray caster.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Vec3 from 'vec3';
import { createRequire } from 'node:module';
import { installKnown, worthKeeping } from './known.js';
const { RaycastIterator } = createRequire(import.meta.url)('prismarine-world').iterators;

/** Everything is stone except the cells opened. */
function world(open, special = {}) {
  const air = new Set(open.map(String));
  const bot = new EventEmitter();
  bot.blockAt = (p) => {
    const f = p.floored(); const k = `${f.x},${f.y},${f.z}`;
    const name = air.has(k) ? 'air' : special[k] ?? 'stone';
    return { name, position: f, boundingBox: name === 'air' ? 'empty' : 'block', transparent: name === 'air', shapes: name === 'air' ? [] : [[0, 0, 0, 1, 1, 1]] };
  };
  bot.world = { raycast(from, dir, range, matcher) {
    const it = new RaycastIterator(from, dir, range); let p = from;
    while (p) { const b = bot.blockAt(new Vec3(p.x, p.y, p.z)); if (matcher(b, it)) return b; p = it.next(); }
    return null;
  } };
  bot.game = { dimension: 'overworld' };
  bot.entity = { id: 1, position: new Vec3(0.5, 0, 0.5), eyeHeight: 1.62 };
  bot.entities = { 1: bot.entity };
  bot.findBlocks = ({ matching }) => Object.keys(special).map((k) => new Vec3(...k.split(',').map(Number))).filter((p) => matching(bot.blockAt(p)));
  return { bot, air };
}
const row = (z0, z1) => { const o = []; for (let z = z0; z <= z1; z++) o.push([0, 0, z], [0, 1, z]); return o; };
const ore = (bot) => bot.findBlocks({ matching: (b) => b.name === 'iron_ore' }).map(String);

test('ore in the wall of its tunnel is seen; ore one block behind the wall is not', () => {
  const { bot } = world(row(0, 6), { '1,1,4': 'iron_ore', '2,1,2': 'iron_ore' });
  installKnown(bot);
  assert.deepEqual(ore(bot), ['(1, 1, 4)']);
});
test('ore open only to a cave behind the wall is not seen, however close', () => {
  const { bot } = world([...row(0, 6), [3, 1, 0], [3, 0, 0]], { '2,1,0': 'iron_ore' });
  installKnown(bot);
  assert.deepEqual(ore(bot), []);
});
test('what it saw it still knows when it has turned a corner, and after a restart', (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'known-')); t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'known.json');
  const a = world(row(0, 6), { '1,1,4': 'iron_ore' }).bot; installKnown(a, { file });
  assert.equal(ore(a).length, 1);
  a.entity.position = new Vec3(50.5, 0, 50.5);
  assert.equal(ore(a).length, 1);
  a.inhabitant.saveKnown();
  const b = world(row(0, 6), { '1,1,4': 'iron_ore' }).bot; b.entity.position = new Vec3(50.5, 0, 50.5); installKnown(b, { file });
  assert.equal(ore(b).length, 1);
  b.game.dimension = 'the_nether';
  assert.equal(ore(b).length, 0, 'the same place in another dimension is another place');
  a.emit('end'); b.emit('end');
});
test('listing creatures gives only those it notices; looking one up by id still works', () => {
  const { bot } = world([...row(0, 6), [5, 0, 0], [5, 1, 0]]);
  installKnown(bot);
  const zombie = { id: 2, name: 'zombie', type: 'hostile', height: 1.9, position: new Vec3(0.5, 0, 5.5) };
  const hidden = { id: 3, name: 'zombie', type: 'hostile', height: 1.9, position: new Vec3(5.5, 0, 0.5) };
  bot.entities[2] = zombie; bot.entities[3] = hidden;
  assert.deepEqual(Object.values(bot.entities).map((e) => e.id).sort(), [1, 2]);
  const ids = []; for (const id in bot.entities) ids.push(id);
  assert.deepEqual(ids.sort(), ['1', '2']);
  assert.equal(bot.entities[3], hidden);
  bot.entities = {}; bot.entities[3] = hidden; // a new login replaces the list
  assert.equal(Object.values(bot.entities).length, 0);
});
test('the drops of a block it broke itself are noticed, other hidden things are not', () => {
  const { bot } = world([...row(0, 2), [1, -1, 3]]);
  installKnown(bot);
  bot.entities[4] = { id: 4, name: 'item', type: 'other', height: 0.25, position: new Vec3(1.5, -1, 3.5) };
  assert.equal(Object.values(bot.entities).length, 1);
  bot.entities = { 5: { id: 5, name: 'item', type: 'other', height: 0.25, position: new Vec3(1.5, -1, 3.5) } };
  bot.emit('diggingCompleted', { position: new Vec3(1, 0, 2) });
  assert.equal(Object.values(bot.entities).length, 1);
});
test('it can tell an empty spot from one it has not seen', () => {
  const { bot } = world([...row(0, 6), [5, 0, 0]]);
  installKnown(bot);
  assert.equal(bot.inhabitant.canSeeSpot(new Vec3(0, 0, 4)), true);
  assert.equal(bot.inhabitant.canSeeSpot(new Vec3(5, 0, 0)), false);
});

test('a chest it put down itself is known behind a wall too, and a household is not forgotten for leaves', () => {
  const { bot } = world(row(0, 6), { '2,1,2': 'chest' }); installKnown(bot); const chest = () => bot.findBlocks({ matching: (b) => b.name === 'chest' }).length;
  assert.equal(chest(), 0); bot.emit('blockPlaced', null, bot.blockAt(new Vec3(2, 1, 2))); assert.equal(chest(), 1);
  const kept = worthKeeping([['a', 'chest'], ['b', 'poppy'], ['c', 'stone'], ['d', 'oak_log'], ['e', 'oak_log']], 2).map(([k]) => k); assert.deepEqual(kept, ['a', 'd', 'e']);
});
