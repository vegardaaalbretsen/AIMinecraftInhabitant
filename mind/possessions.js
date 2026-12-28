// Noticing a loss (prompt 02a). The mind remembers what it last saw of its chests, its displayed things and its
// named animals, and compares that with what it finds. A loss is logged only from what it saw itself: a chest it
// opened, a frame it looked at, the place where an animal used to be. It never asks the server.
//
// Whether a thing is "its own" is not decided here: every chest it has opened, every frame it has seen holding
// something and every named animal it has seen is remembered. The Director decides what a loss means.

import { tally } from './finish.js';

const NEAR = 6;            // blocks: close enough to see whether a frame or an animal is still there
const ANIMAL_GONE_MS = 60_000; // an animal not in sight from its spot for this long is missing, not just behind it

const NO_CHEST = 'no chest there';
const key = (p) => `${p.x},${p.y},${p.z}`;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** What is fewer now than before: {item: how many fewer}. */
export function fewer(before, now) {
  const out = {};
  for (const [k, v] of Object.entries(before ?? {})) if ((now?.[k] ?? 0) < v) out[k] = v - (now?.[k] ?? 0);
  return out;
}

export class Possessions {
  constructor(now = () => Date.now()) {
    this.now = now;
    this.chests = new Map();  // "x,y,z" -> {block, x, y, z, contents, at}
    this.frames = new Map();  // "x,y,z" -> {x, y, z, item, at}
    this.animals = new Map(); // name -> {kind, called, x, y, z, at, missingSince, reported}
  }

  /** Restores the memory from the log: the last chest contents, frames and animals seen. */
  restore(events) {
    for (const e of events) {
      if (e.kind === 'container_seen') this.#seen({ mc_day: e.mc_day, ...e.details }, e.real_time);
      else if (e.kind === 'loss_noticed' && e.details?.now === NO_CHEST) this.chests.delete(key(e.details));
    }
  }

  /**
   * A chest it opened. Returns a loss to log, or null. What it takes or puts in itself happens between 'opened'
   * and 'closed', so only the difference between the last close and the next open counts.
   */
  container(d) {
    const last = this.chests.get(key(d));
    this.#seen(d, this.now());
    if (d.when === 'closed' || !last) return null;
    const gone = fewer(last.contents, d.contents);
    if (!Object.keys(gone).length) return null;
    return { what: 'chest', block: d.block, x: d.x, y: d.y, z: d.z, missing: gone, was: last.contents, now: d.contents };
  }

  /** Remembers a chest as it was at this moment. One it has put something into itself counts as its own store. */
  #seen(d, at) {
    const k = key(d); const last = this.chests.get(k);
    const added = d.when === 'closed' && last?.when === 'opened' && Object.keys(fewer(d.contents, last.contents)).length > 0;
    this.chests.set(k, { ...d, at, mine: !!last?.mine || added });
  }

  /** It went to a chest it remembers and there is none. Returns the loss to log, or null. */
  chestGone(at) {
    const last = this.chests.get(key(at));
    if (!last) return null;
    this.chests.delete(key(at));
    return { what: 'chest', block: last.block, x: last.x, y: last.y, z: last.z, missing: last.contents, was: last.contents, now: NO_CHEST };
  }

  /** How many of an item lie in the chests it has filled itself, as it last saw them. */
  stored(item) {
    let n = 0;
    for (const c of this.chests.values()) if (c.mine) n += tally(c.contents, item);
    return n;
  }

  /** Everything in the chests it has filled itself, as it last saw them. */
  allStored() {
    const all = {};
    for (const c of this.chests.values()) if (c.mine) for (const [k, n] of Object.entries(c.contents ?? {})) all[k] = (all[k] ?? 0) + n;
    return all;
  }

  /** What it perceives now. Returns the losses to log. */
  perceived(p) {
    const me = p?.where;
    if (!me || me.x == null) return [];
    const losses = [];
    const ents = p.entities ?? [];

    // item frames: a frame it saw holding something, now empty, holding something else, or gone
    const framesSeen = ents.filter((e) => 'holds' in e);
    for (const f of framesSeen) {
      const k = key(f);
      const last = this.frames.get(k);
      if (f.holds) this.frames.set(k, { x: f.x, y: f.y, z: f.z, item: f.holds, at: this.now() });
      if (last && last.item !== f.holds) {
        losses.push({ what: 'display', x: f.x, y: f.y, z: f.z, missing: { [last.item]: 1 }, was: last.item, now: f.holds ?? 'empty frame' });
        if (!f.holds) this.frames.delete(k);
      }
    }
    for (const [k, last] of this.frames) {
      if (dist(me, last) > NEAR) continue;
      if (framesSeen.some((f) => key(f) === k)) continue;
      losses.push({ what: 'display', x: last.x, y: last.y, z: last.z, missing: { [last.item]: 1 }, was: last.item, now: 'no frame' });
      this.frames.delete(k);
    }

    // named animals: seen anywhere means it is there; not seen from where it was, for a while, means missing
    const named = ents.filter((e) => e.called && e.kind !== 'player');
    for (const a of named) this.animals.set(a.called, { kind: a.name, called: a.called, x: a.x, y: a.y, z: a.z, at: this.now(), missingSince: null, reported: false });
    for (const [name, last] of this.animals) {
      if (named.some((a) => a.called === name)) continue;
      if (dist(me, last) > NEAR) { last.missingSince = null; continue; }
      last.missingSince ??= this.now();
      if (!last.reported && this.now() - last.missingSince >= ANIMAL_GONE_MS) {
        last.reported = true;
        losses.push({ what: 'animal', kind: last.kind, called: name, x: last.x, y: last.y, z: last.z, missing: { [`${last.kind} called ${name}`]: 1 }, last_seen: new Date(last.at).toISOString() });
      }
    }
    return losses;
  }
}
