// Where it died, what killed it and what it dropped there, read from the event log so a restart forgets nothing.
// It only states what happened. Whether to go back is the character's to decide.
const SAME_DEATH_MS = 5000; // the body reports a death twice: once with the cause, once with what it carried
const KEEP = 5;
const DAYS = 5;             // Minecraft days after which a place is no longer mentioned
const THERE = 8;            // blocks: this close, it has been back
const AT_IT = 4;            // blocks: this close, it would see what still lies there

export class Deaths {
  constructor(now = () => Date.now()) { this.now = now; /** @type {any[]} */ this.list = []; }

  /** One death report from the body. Returns the death it belongs to. */
  died(details = {}, where = null, at = this.now()) {
    let d = this.list.at(-1);
    if (!d || at - d.at > SAME_DEATH_MS) {
      d = { at, x: round(where?.x), y: round(where?.y), z: round(where?.z), dimension: where?.dimension ?? null, day: where?.mc_day ?? null, time: where?.mc_time ?? null, cause: null, dropped: {}, been_back: false, gone: false };
      this.list.push(d);
      if (this.list.length > KEEP) this.list.shift();
    }
    if (details.message) d.cause = details.message;
    if (details.carried) d.dropped = details.carried;
    return d;
  }

  /** @param {object[]} events death and death_place_visited events, oldest first */
  restore(events) {
    for (const e of events) {
      if (e.kind === 'death') this.died(e.details, e, Date.parse(e.real_time));
      else for (const d of this.list) if (d.x === e.details.x && d.y === e.details.y && d.z === e.details.z) { d.been_back = true; if (e.kind === 'death_place_empty') d.gone = true; }
    }
  }

  /** Called with each perception. Returns the places it has just come back to. */
  perceived(p) {
    const w = p?.where; const out = [];
    if (w?.x == null || !(p.health > 0)) return out;
    for (const d of this.list) {
      if (d.been_back || d.dimension !== w.dimension || this.now() - d.at < 10_000) continue;
      if (Math.hypot(w.x - d.x, w.y - d.y, w.z - d.z) <= THERE) { d.been_back = true; out.push(d); }
    }
    return out;
  }

  /** The places it stands at now and sees nothing of what it dropped: it is gone, however well it remembers it. */
  empty(p) {
    const w = p?.where; if (w?.x == null || !(p.health > 0)) return [];
    const lying = (p.entities ?? []).filter((e) => String(e.name).startsWith('item:')).map((e) => e.name.slice(5));
    const out = this.list.filter((d) => !d.gone && Object.keys(d.dropped).length && d.dimension === w.dimension && this.now() - d.at >= 10_000
      && Math.hypot(w.x - d.x, w.y - d.y, w.z - d.z) <= AT_IT && !lying.some((n) => d.dropped[n]));
    for (const d of out) d.gone = true;
    return out;
  }

  /** The lines a prompt shows, newest first. */
  describe(where) {
    return this.list.filter((d) => d.x != null && (where?.mc_day == null || d.day == null || where.mc_day - d.day <= DAYS)).reverse().map((d) => {
      const minutes = Math.round((this.now() - d.at) / 60_000);
      const far = where?.x != null && where.dimension === d.dimension ? `, ${Math.round(Math.hypot(where.x - d.x, where.y - d.y, where.z - d.z))} blocks from here` : '';
      const things = Object.entries(d.dropped).map(([k, v]) => `${k} x${v}`).join(', ');
      const left = !things ? 'It dropped nothing it knows of.' : d.gone ? 'It has been back at that very spot since and saw nothing of its things lying there: they are picked up or gone.' : d.been_back ? 'It has been back near there since.' : `It dropped there: ${things}.`;
      return `- at ${d.x} ${d.y} ${d.z} in the ${d.dimension ?? 'overworld'}${far}, on day ${d.day ?? '?'} (${minutes} minutes ago): ${d.cause ?? 'cause unknown'}. ${left}`;
    });
  }
}
const round = (v) => (v == null ? null : Math.round(v));
