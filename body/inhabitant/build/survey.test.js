// The survey against a small made-up world: what a design takes, what stands, what is in the way.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inTheWay, otherHalves, survey, nextItem, planFor, tooHard } from './builder.js';
import { matches } from './place.js';
import { groundWords, liftWords } from '../../../mind/plan.js';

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

test('what stands in a building is part of it: it is not built while its bed stands somewhere else', () => {
  const with_ = (contents) => ({ ...site, design: { ...design, contents } }); const furnished = with_([{ block: 'black_bed', at: [1, 2] }, { block: 'chest', at: [3, 3] }]);
  const plan = planFor(world(), furnished); assert.deepEqual(plan.questions, []); assert.deepEqual(plan.space, { floor: 9, taken: 3 });
  const bed = plan.blocks.filter((b) => b.block === 'black_bed').sort((a, b) => b.z - a.z); assert.deepEqual(bed.map((b) => [b.x, b.y, b.z, b.props.part, b.props.facing, !!b.auto]), [[1, 65, -2, 'foot', 'north', false], [1, 65, -3, 'head', 'north', true]]);
  const put = Object.fromEntries(plan.blocks.filter((b) => b.group !== 'contents').map((b) => [`${b.x},${b.y},${b.z}`, { name: b.block, props: b.props }]));
  const shell = survey(world(put), furnished); assert.equal(shell.built, false); assert.deepEqual(shell.needs, {}, 'the materials are what the walls take; the bed may still be slept in elsewhere');
  assert.deepEqual(shell.contents.map((c) => [c.block, c.stands]).sort(), [['black_bed', false], ['chest', false]]); assert.ok(['black_bed', 'chest'].includes(nextItem(world(put), plan)));
  const full = Object.fromEntries(plan.blocks.map((b) => [`${b.x},${b.y},${b.z}`, { name: b.block, props: b.props }])); assert.equal(survey(world(full), furnished).built, true);
  assert.equal(survey(world({ ...put, '1,65,-3': 'dirt' }), furnished).clear, 1, 'what lies where the head of the bed comes is in the way');
  assert.equal(survey(world(put), site).unfurnished, true); assert.equal(survey(world(put), site).built, true, 'a design from before is as it was'); assert.equal(survey(world(put), with_([])).unfurnished, false);
});
test('a thing that cannot stand where the design says is asked about, with where it could be', () => {
  const ask = (...contents) => survey(world(), { ...site, design: { ...design, contents } }).questions;
  assert.match(ask({ block: 'chest', at: [0, 2] })[0], /not inside the room; the room is 1 to 3 across and 1 to 3 back/); assert.match(ask({ block: 'chest', at: [2, 1] })[0], /the way in at the door/);
  assert.match(ask({ block: 'chest', at: [1, 1] }, { block: 'furnace', at: [1, 1] })[0], /taken by the chest/); assert.match(ask({ block: 'red_bed', at: [1, 3], head: 'back' })[0], /no room for its head towards the back/);
  assert.match(ask({ block: 'chest' })[0], /where does it stand/); assert.match(ask({ block: 'chest', at: [1, 1], floor: 2 })[0], /on which floor/);
});
test('a room underground is furnished too', () => {
  const s = planFor(world(), { ...site, design: { kind: 'room_underground', footprint: { shape: 'rect', width: 4, depth: 5 }, height: 3, depth: 5, materials: { stairs: 'oak_stairs' }, contents: [{ block: 'red_bed', at: [0, 3] }] } });
  assert.deepEqual(s.questions, []); assert.equal(s.blocks.find((b) => b.block === 'red_bed').y, 60); assert.deepEqual(s.space, { floor: 20, taken: 2 });
});

test('what comes with another block is put down by that other one: a head by its foot, an upper half by its lower', async () => {
  const { comesWith } = await import('./place.js');
  const foot = { block: 'red_bed', x: 5, y: 65, z: 5, props: { facing: 'west', part: 'foot' } }; const head = { block: 'red_bed', x: 4, y: 65, z: 5, props: { facing: 'west', part: 'head' }, auto: true };
  const low = { block: 'oak_door', x: 1, y: 65, z: 1, props: {} }; const up = { block: 'oak_door', x: 1, y: 66, z: 1, props: {}, auto: true };
  const all = [low, up, foot, head]; assert.equal(comesWith(all, head), foot); assert.equal(comesWith(all, up), low);
});

test('a site chosen on top of a tree is told as that, with what it would take on the ground, and leaves carry no foundation', () => {
  const put = {}; for (let x = -1; x < 6; x++) for (let z = -5; z < 2; z++) for (let y = 68; y <= 70; y++) put[`${x},${y},${z}`] = 'oak_leaves'; for (let y = 65; y < 68; y++) put[`2,${y},-2`] = 'oak_log';
  const s = survey(world(put), { ...site, y: 70 }); assert.equal(s.lift.by, 6); assert.equal(s.lift.level, 64); assert.equal(s.lift.at_level.fill, 0); assert.ok(s.lift.trees >= 25);
  assert.ok(s.fill >= 125, 'down through the leaves to the ground'); assert.equal(survey(world(), site).lift, null);
  assert.match(liftWords(s), /hang 6 blocks above the ground, which lies at y 64 there: what seemed ground is the top of trees.*With y 64 instead, 0 blocks/);
});

test('what lies under the floor of a new building is told, and where there is free ground', () => {
  const s = survey(world({ '1,63,-1': 'black_bed', '1,63,-2': 'black_bed', '3,62,-3': 'chest' }), site);
  assert.deepEqual(s.stands.things.map((t) => t.block).sort(), ['black_bed', 'chest']); assert.equal(s.elsewhere.length, 3);
  const words = groundWords(s, (t) => t.block === 'chest'); assert.match(words, /UNDER ITS FLOOR stand .*black_bed at 1 63 -\d \(somebody else put it there\)/); assert.match(words, /chest at 3 62 -3 \(put there by itself\)/); assert.match(words, /Ground for the same outline/);
  assert.equal(groundWords(survey(world(), site)), null, 'on empty ground nothing is said');
  const old = survey(world(Object.fromEntries([0, 1, 2, 3, 4].flatMap((x) => [65, 66].map((y) => [`${x},${y},-2`, 'oak_planks'])))), site); assert.match(groundWords(old), /10 blocks somebody has built with/);
  assert.ok(old.elsewhere.every((g) => Math.abs(g.x) >= 5 || Math.abs(g.z) >= 1));
});

test('a stone where the top of the door comes is in the way too', () => {
  const bot = world(); const plan = planFor(bot, site); const door = plan.blocks.find((b) => b.block === 'oak_door' && !b.auto); const [top] = otherHalves(plan.blocks, door); assert.equal(top.y, door.y + 1);
  assert.equal(survey(world({ [`${top.x},${top.y},${top.z}`]: 'cobblestone' }), site).clear, survey(bot, site).clear + 1);
});

test('it knows when any part of its body is where a block goes', () => {
  const pos = { x: 5, y: 64, z: 5 };
  assert.equal(inTheWay({ x: 5.5, y: 64, z: 5.5 }, pos), true); assert.equal(inTheWay({ x: 6.2, y: 64, z: 5.5 }, pos), true, 'its middle over the next block, a shoulder in this one');
  assert.equal(inTheWay({ x: 6.4, y: 64, z: 5.5 }, pos), false); assert.equal(inTheWay({ x: 5.5, y: 65, z: 5.5 }, pos), false); assert.equal(inTheWay({ x: 5.5, y: 65, z: 5.5 }, pos, true), true, 'standing on it');
});

test('the path to a door lies on the ground, not on the porch over it, and a ladder is a ladder on whichever wall', () => {
  const d = { ...design, decoration: [{ type: 'path_to_door', block: 'cobblestone', length: 2 }], details: [{ block: 'oak_planks', from: [2, 4, -1], to: [2, 4, -1], what: 'a porch roof' }] };
  const plan = planFor(world(), { ...site, design: d }); assert.deepEqual(plan.questions, []); const porch = plan.blocks.find((b) => b.part === 'a porch roof' || b.what === 'a porch roof' || (b.block === 'oak_planks'));
  const full = Object.fromEntries(plan.blocks.map((b) => [`${b.x},${b.y},${b.z}`, { name: b.block, props: b.props }])); for (const c of plan.columns) full[`${c.x},64,${c.z}`] = 'cobblestone';
  assert.ok(plan.columns.some((c) => c.x === porch.x && c.z === porch.z && c.own?.includes(porch.y))); const s = survey(world(full), { ...site, design: d }); assert.equal(s.right, s.total);
  assert.ok(matches({ name: 'ladder', getProperties: () => ({ facing: 'north' }) }, { block: 'ladder', props: { facing: 'east' } }));
});

test("the room round a building ends at the neighbour's, and so does its path: nothing of either comes down for it", () => {
  const d = { ...design, decoration: [{ type: 'path_to_door', block: 'cobblestone', length: 4 }] }; const put = {}; for (let x = -1; x < 6; x++) for (let y = 65; y < 69; y++) for (const z of [2, 3]) put[`${x},${y},${z}`] = 'oak_planks';
  const bot = world(put); bot.inhabitant = { leftovers: { isOwn: () => false } }; const plan = planFor(bot, { ...site, design: d }); const s = survey(bot, { ...site, design: d });
  assert.ok(!plan.air.some((a) => put[`${a.x},${a.y},${a.z}`])); assert.ok(plan.columns.length && plan.columns.every((c) => c.z < 2)); assert.equal(s.stands.others.in_way, 0); assert.match(groundWords(s), /side by side as they are drawn/);
  const over = { ...put, '2,66,-4': 'oak_planks' }; for (let z = -4; z < 2; z++) over[`5,67,${z}`] = 'oak_planks'; for (let x = 2; x < 6; x++) over[`${x},66,-4`] = 'oak_planks'; over['5,66,-3'] = 'oak_planks';
  const b2 = world(over); b2.inhabitant = bot.inhabitant; assert.ok(survey(b2, { ...site, design: d }).stands.others.in_way >= 1, 'what stands in its walls does count');
});

test('a corner post drawn by hand goes up with the wall it stands in, a ladder after it', () => {
  const d = { ...design, details: [{ block: 'oak_log', from: [0, 1, 0], to: [0, 3, 0], what: 'corner post' }, { block: 'ladder', from: [2, 1, 4], to: [2, 1, 4], facing: 'front', what: 'ladder' }] };
  const b = planFor(world(), { ...site, design: d }).blocks; const at = (n) => b.findIndex(n); const post = at((x) => x.part === 'corner post' && x.y === 65); const over = at((x) => x.group === 'walls' && x.y === 66);
  assert.ok(post >= 0 && post < over); assert.ok(at((x) => x.block === 'ladder') > b.findLastIndex((x) => x.group === 'walls'));
});
