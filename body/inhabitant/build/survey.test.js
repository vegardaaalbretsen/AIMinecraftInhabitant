// The survey against a small made-up world: what a design takes, what stands, what is in the way.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { survey, nextItem, planFor, tooHard } from './builder.js';
import { matches } from './place.js';

/** A flat world with its top ground block at y 64; blocks put in it are remembered. */
function world(put = {}) {
  const inv = [];
  return {
    version: '1.21.11', put, inventory: { items: () => inv }, carry: (name, count) => inv.push({ name, count }),
    blockAt: (p) => {
      const b = put[`${p.x},${p.y},${p.z}`] ?? (p.y > 64 ? 'air' : 'dirt');
      const name = typeof b === 'string' ? b : b.name; const props = b.props ?? {};
      return { name, position: p, boundingBox: name === 'air' ? 'empty' : 'block', getProperties: () => props, _properties: props };
    },
  };
}
const design = { kind: 'building', purpose: 'a test', footprint: { shape: 'rect', width: 5, depth: 5 }, floors: 1, wall_height: 3, roof: { shape: 'flat', battlements: false }, roof_access: false,
  materials: { walls: 'cobblestone', floor: 'cobblestone', foundation: 'cobblestone', roof: 'cobblestone', door: 'oak_door' }, symmetry: 'none', openings: [{ type: 'door', wall: 'front', at: 'center' }], decoration: [] };
const site = { design, x: 0, y: 64, z: 0, facing: 'south' };

test('dirt that grass has grown over still counts as dirt', () => {
  const soil = { block: 'dirt' }; const b = (name) => ({ name, getProperties: () => ({ snowy: false }) });
  assert.ok(matches(b('grass_block'), soil)); assert.ok(matches(b('dirt'), { block: 'grass_block' })); assert.ok(!matches(b('stone'), soil));
});

test('a survey counts what the design takes, what stands and what is in the way', () => {
  const bot = world({ '1,65,1': 'stone', '2,66,-2': 'stone' });
  const s = survey(bot, site);
  assert.deepEqual(s.questions, []); assert.equal(s.loaded, true);
  assert.equal(s.total, 97); assert.equal(s.right, 0); assert.equal(s.built, false);
  assert.equal(s.needs.cobblestone, 96); assert.equal(s.needs.oak_door, 1);
  assert.deepEqual(s.ground, [64, 66]); assert.ok(s.clear >= 25, 'the ground where the floor goes comes out');
  assert.equal(nextItem(bot, planFor(bot, site)), 'cobblestone');
  for (const b of planFor(bot, site).blocks.slice(0, 25)) bot.put[`${b.x},${b.y},${b.z}`] = 'cobblestone';
  const half = survey(bot, site);
  assert.equal(half.right, 25); assert.equal(half.needs.cobblestone, 71); assert.deepEqual(half.parts.floor, { done: 25, of: 25 });
});

test('a survey asks for what is left open, and says how a design is written', () => {
  const s = survey(world(), { ...site, design: { kind: 'building' } });
  assert.ok(s.questions.length > 3); assert.match(s.format, /footprint: \{shape/);
  assert.match(survey(world(), { ...site, facing: 'up' }).questions[0], /facing/);
});

test('a missing door holds nothing up: the roof comes next while there is stone for it', () => {
  const bot = world(); const plan = planFor(bot, site);
  for (const b of plan.blocks) if (b.group === 'floor' || b.group === 'walls') bot.put[`${b.x},${b.y},${b.z}`] = 'cobblestone';
  bot.carry('cobblestone', 20);
  assert.equal(nextItem(bot, plan), 'cobblestone');
  for (const b of plan.blocks) if (b.group === 'roof') bot.put[`${b.x},${b.y},${b.z}`] = 'cobblestone';
  assert.equal(nextItem(bot, plan), 'oak_door');
});

test('a bed and a chest in the room stay and count as no obstacle; where a wall comes they are named', () => {
  const plan = planFor(world(), site); const room = plan.air.find((a) => a.part.startsWith('inside') && a.y === 65);
  const wall = plan.blocks.find((b) => b.group === 'walls' && b.y === 65);
  const put = Object.fromEntries(plan.blocks.map((b) => [`${b.x},${b.y},${b.z}`, { name: b.block, props: b.props }]));
  put[`${room.x},${room.y},${room.z}`] = 'chest';
  const done = survey(world({ ...put }), site); assert.equal(done.built, true); assert.deepEqual(done.inside, [{ block: 'chest', x: room.x, y: room.y, z: room.z }]);
  const s = survey(world({ [`${wall.x},${wall.y},${wall.z}`]: 'chest' }), site); assert.deepEqual(s.breaks.map((b) => b.block), ['chest']); assert.deepEqual(s.inside, []);
});

test('a room underground has rock over it', () => {
  const room = { kind: 'room_underground', footprint: { shape: 'rect', width: 4, depth: 5 }, height: 3, depth: 2, materials: { stairs: 'oak_stairs' } };
  assert.match(survey(world(), { ...site, design: room }).questions[0], /no roof/);
  assert.deepEqual(survey(world(), { ...site, design: { ...room, depth: 4 } }).questions, []);
});

test('rock in the way is told apart, and without a pickaxe the build is not begun', async () => {
  const { BUILD_SKILLS } = await import('./skill.js'); const bot = world({ '1,65,1': 'stone', '2,66,-2': 'stone' }); const look = bot.blockAt;
  bot.blockAt = (p) => { const b = look(p); return b.name === 'stone' ? { ...b, material: 'mineable/pickaxe', harvestTools: { 7: true } } : b; };
  const all = survey(bot, site).rock.stone; assert.ok(all >= 1); bot.carry('cobblestone', 200); bot.carry('dirt', 20); bot.carry('oak_door', 1);
  assert.match(BUILD_SKILLS.build.needs(bot, site).join(), /a pickaxe: \d+ stone stand in the way/); assert.ok(tooHard(bot, { material: 'mineable/pickaxe', harvestTools: { 7: true } }));
  bot.inventory.items().push({ name: 'stone_pickaxe', count: 1, type: 7 }); assert.deepEqual(BUILD_SKILLS.build.needs(bot, site), []);
  assert.equal(tooHard(bot, { material: 'mineable/pickaxe', harvestTools: { 7: true } }), false); assert.equal(tooHard(bot, { material: 'mineable/shovel' }), false);
});

test('a survey says which ground the design covers, whichever way it faces', () => {
  const lies = (facing) => { const { x, z } = survey(world(), { ...site, facing }).covers; return [x, z]; };
  assert.deepEqual(lies('north'), [[-4, 0], [0, 4]]); assert.deepEqual(lies('south'), [[0, 4], [-4, 0]]);
  assert.deepEqual(lies('east'), [[-4, 0], [-4, 0]]); assert.deepEqual(lies('west'), [[0, 4], [0, 4]]);
  assert.equal(survey(world(), site).rooms, true);
});
