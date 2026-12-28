// The mind's end of the body interface (body/inhabitant/interface.js, docs/INTERFACE.md).
// The mind only ever talks to a BodyLink. The real one sends IPC messages to the body process;
// FakeBody (fake_body.js) answers the same requests in tests.
import { EventEmitter } from 'node:events';

export class BodyGoneError extends Error {
  constructor(why = 'the body is not connected') { super(why); this.name = 'BodyGoneError'; }
}

/**
 * Emits 'event' (kind, details, where) for body events and 'heartbeat' (msg) for heartbeats.
 * request() rejects with BodyGoneError while no body process is attached, or when it goes away mid-request.
 */
export class BodyLink extends EventEmitter {
  constructor() {
    super();
    this.send = null;
    this.nextId = 1;
    this.pending = new Map();
    this.lastHeartbeat = null;
  }

  /** Attach to a body process. @param {(msg:object)=>void} send */
  attach(send) { this.send = send; this.emit('attached'); }

  /** The body process went away: every open request fails. */
  detach(why = 'the body process exited') {
    this.send = null;
    for (const { reject, timer } of this.pending.values()) { clearTimeout(timer); reject(new BodyGoneError(why)); }
    this.pending.clear();
    this.emit('detached');
  }

  get attached() { return !!this.send; }

  /** Feed one message from the body process. */
  receive(m) {
    if (m?.type === 'reply') {
      const p = this.pending.get(m.id);
      if (!p) return;
      this.pending.delete(m.id);
      clearTimeout(p.timer);
      if (m.ok) p.resolve(m.value); else p.reject(new Error(m.error));
    } else if (m?.type === 'event') {
      this.emit('event', m.kind, m.details ?? {}, m.where ?? null);
    } else if (m?.type === 'heartbeat') {
      this.lastHeartbeat = m;
      this.emit('heartbeat', m);
    }
  }

  /** @param {'do_skill'|'stop'|'perceive'|'skills'|'survey'|'room'|'say'|'unknown_names'|'quit'} name */
  request(name, args = {}, timeoutMs = 60_000) {
    if (!this.send) return Promise.reject(new BodyGoneError());
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`The body did not answer ${name} within ${timeoutMs} ms`)); }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      try { this.send({ type: 'request', id, name, args }); } catch (e) { clearTimeout(timer); this.pending.delete(id); reject(new BodyGoneError(e.message)); }
    });
  }

  /** Runs a skill. Waits as long as the skill may take, plus a margin. */
  doSkill(skill, args, timeoutS = 900) { return this.request('do_skill', { skill, args }, (timeoutS + 60) * 1000); }
  stop() { return this.request('stop', {}, 20_000); }
  perceive() { return this.request('perceive', {}, 20_000); }
  /** Holds a design against its site: what it takes, what stands, what is in the way. Changes nothing. */
  survey(site) { return this.request('survey', site, 20_000); }
  /** What stands round its bed. @param {{x:number, y:number, z:number}} bed */
  room(bed) { return this.request('room', bed, 20_000); }
  /** Says a line in chat, or to one player alone. @param {string} text @param {string|null} [to] */
  say(text, to = null) { return this.request('say', { text, to }, 10_000); }
  /** Which of these names the game does not have. @param {{items:string[], blocks:string[]}} names */
  unknownNames(names) { return this.request('unknown_names', names, 20_000); }
  skills() { return this.request('skills', {}, 20_000); }
}
