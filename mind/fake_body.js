// A fake body for testing the mind without Minecraft. It speaks the same protocol as body/inhabitant/process.js,
// so the mind under test uses a real BodyLink attached to it.
import { BodyLink } from './body_link.js';

/**
 * @param {{perception?:object, skills?:Record<string,(args:object, body:FakeBody)=>object|Promise<object>>}} o
 *   skills: name -> handler returning a SkillResult-like object ({ok, reason?, ...}); missing skills fail with unknown_skill.
 */
export class FakeBody {
  constructor({ perception = {}, skills = {}, survey = () => ({ questions: [], loaded: false }), room = () => ({ loaded: false }) } = {}) {
    this.survey = survey; this.room = room;
    this.unknown = []; // names the game does not have
    this.perception = { ...defaultPerception(), ...perception };
    this.skills = skills;
    this.requests = []; this.said = [];
    this.link = new BodyLink();
    this.link.attach((m) => setImmediate(() => this.#handle(m)));
  }

  async #handle(m) {
    this.requests.push({ name: m.name, args: m.args });
    const reply = (ok, v) => this.link.receive(ok ? { type: 'reply', id: m.id, ok: true, value: v } : { type: 'reply', id: m.id, ok: false, error: String(v) });
    try {
      if (m.name === 'perceive') return reply(true, structuredClone(this.perception));
      if (m.name === 'unknown_names') return reply(true, this.unknown.filter((u) => [...m.args.items, ...m.args.blocks].includes(u.name)));
      if (m.name === 'survey') return reply(true, this.survey(m.args));
      if (m.name === 'room') return reply(true, this.room(m.args));
      if (m.name === 'say') { this.said.push(m.args); return reply(true, m.args.text); }
      if (m.name === 'stop') return reply(true, null);
      if (m.name === 'quit') return reply(true, null);
      if (m.name === 'do_skill') {
        const { skill, args = {} } = m.args;
        const h = this.skills[skill];
        const started = Date.now();
        const r = h ? await h(args, this) : { ok: false, reason: 'unknown_skill', message: `There is no skill called ${skill}.` };
        return reply(true, { skill, args, message: '', ms: Date.now() - started, gained: {}, lost: {}, ...r });
      }
      reply(false, `Unknown request ${m.name}`);
    } catch (e) { reply(false, e.message); }
  }

  /** Sends a body event to the mind. */
  event(kind, details = {}) { this.link.receive({ type: 'event', kind, details, where: this.perception.where }); }
  /** The body process dies. */
  crash() { this.link.detach('fake crash'); }
}

export function defaultPerception() {
  return {
    where: { mc_day: 1, mc_time: 1000, dimension: 'overworld', x: 0, y: 64, z: 0 },
    health: 20, food: 20, saturation: 5, oxygen: 20, is_day: true, raining: false, sleeping: false,
    in_water: false, on_ground: true, roof: null, light: 15, biome: 'plains', held: null, armor: [],
    inventory: {}, empty_slots: 36, blocks: { grass_block: { count: 50, nearest: { x: 0, y: 63, z: 0, distance: 1 } } }, entities: [],
  };
}
