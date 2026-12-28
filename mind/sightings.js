// Where it saw animals, and where it looked for something in vain. Without this each search began from nothing: Toto
// walked in eleven directions for the same animal, some of them twice. Only what it saw itself is kept (rule 7), and
// it is told as it was: an animal walks on, and what lives in a place tends to stay near it.
const APART = 64;   // blocks: seen this far from the last spot is another place
const SPOTS = 3;    // places kept for each kind
const KINDS = 12; const LOOKS = 10; // how much is told
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const away = (a, w) => (w?.x == null ? '' : `, ${Math.round(flat(a, w))} blocks from here`);
const ALIVE = new Set(['animal', 'passive', 'water_creature']);

export class Sightings {
  constructor() { this.seen = new Map(); this.looks = []; }

  /** @param {{kind:string, mc_day:number|null, details:any}[]} events oldest first */
  restore(events) {
    for (const e of events) {
      if (e.kind === 'creature_seen') this.#keep({ ...e.details, day: e.mc_day });
      else if (e.kind === 'choice_input') this.perceived({ where: { mc_day: e.mc_day }, entities: e.details?.perception?.entities }); // seen before sightings had an event of their own
      else this.searched(e.details, e.mc_day);
    }
  }

  /** What it perceives now. Returns the sightings worth noting in the log: a new kind, a new place, or another day. */
  perceived(p) {
    const fresh = []; const day = p?.where?.mc_day ?? null;
    for (const e of p?.entities ?? []) {
      if (!ALIVE.has(e.kind) || e.hostile || e.x == null) continue;
      const s = { name: e.name, look: e.wool && e.wool !== 'sheared' ? `${e.wool} wool` : null, x: e.x, y: e.y, z: e.z };
      if (this.#keep({ ...s, day })) fresh.push(s);
    }
    return fresh;
  }

  #keep(s) {
    const key = s.look ? `${s.name} (${s.look})` : s.name; const all = this.seen.get(key) ?? [];
    const old = all.find((o) => flat(o, s) < APART);
    this.seen.set(key, [s, ...all.filter((o) => o !== old)].slice(0, SPOTS));
    return !old || old.day !== s.day;
  }

  /** A search that ended. */
  searched(r, day) {
    // what it walked past while it looked for something else: one looked for a pig, passed sheep, and a day later said it had never seen any
    if (r?.skill === 'search') for (const o of r.details?.passed ?? []) this.#keep({ name: o.name, look: null, x: o.x, y: o.y, z: o.z, day });
    if (r?.skill !== 'search' || r.ok || !r.details?.told || !(r.details.walked >= 16)) return;
    const m = /from (-?\d+) (-?\d+) to (-?\d+) (-?\d+)/.exec(r.details.told); if (!m) return;
    this.looks = [...this.looks, { what: r.args.what, day, x: +m[1], z: +m[2], x2: +m[3], z2: +m[4], met: r.details.passed ? null : /creatures it passed: ([^;]+)$/.exec(r.details.told)?.[1] ?? null }].slice(-LOOKS);
  }

  describe(where) {
    const kinds = [...this.seen].sort((a, b) => (b[1][0].day ?? 0) - (a[1][0].day ?? 0)).slice(0, KINDS)
      .map(([k, all]) => `- ${k}: ${all.map((s) => `at ${s.x} ${s.y} ${s.z} on day ${s.day ?? '?'}${away(s, where)}`).join('; ')}`);
    const looks = this.looks.map((l) => `- ${l.what}: none on the way from ${l.x} ${l.z} to ${l.x2} ${l.z2}, on day ${l.day ?? '?'}${l.met ? `; on that way it passed ${l.met}` : ''}`);
    return [...kinds, ...(looks.length ? ['Looked for in vain (x and z):', ...looks] : [])].join('\n') || null;
  }
}
