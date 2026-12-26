// The one queue for every model call.
// - Priority comes from the role in config (Talker first, then Planner, Director, night shift, ...).
// - At most idun.max_parallel calls run at once; idun.reserved_for_talker of them only the Talker may use.
// - Each attempt has the role's timeout. Timeouts, network errors, 429 and 5xx are retried after
//   queue.retry_delays_ms; other errors are not.
// - After queue.unavailable_after_failures failed attempts in a row the models count as unavailable:
//   waiting and new calls fail at once with ModelsUnavailableError, and a probe runs every
//   queue.probe_every_s until the endpoint answers again.
// - Every attempt is written to the event log with its full input and output.

export class ModelsUnavailableError extends Error {
  constructor() { super('Models are unavailable'); this.name = 'ModelsUnavailableError'; }
}

export class HttpError extends Error {
  /** @param {number} status */
  constructor(status, body) { super(`HTTP ${status}: ${String(body).slice(0, 500)}`); this.status = status; this.name = 'HttpError'; }
}

/** @param {any} err */
export function isRetryable(err) {
  if (err instanceof HttpError) return err.status === 429 || err.status >= 500;
  return true; // timeouts, refused connections, dropped streams
}

/**
 * @typedef {{chat:(req:object, o:{signal:AbortSignal, onFirstToken:()=>void}) => Promise<object>,
 *            embed?:(req:object, o:{signal:AbortSignal}) => Promise<object>,
 *            probe:(o:{signal:AbortSignal}) => Promise<unknown>}} Transport
 */

export class ModelQueue {
  /**
   * @param {{config:any, transport:Transport, log?:{appendModelCall:Function, append:Function}|null,
   *          now?:()=>number, sleep?:(ms:number)=>Promise<void>, onState?:(state:string)=>void}} o
   */
  constructor({ config, transport, log = null, now = () => Date.now(), sleep = (ms) => new Promise((r) => setTimeout(r, ms)), onState }) {
    this.config = config;
    this.transport = transport;
    this.log = log;
    this.now = now;
    this.sleep = sleep;
    this.onState = onState;
    this.max = config.idun.max_parallel;
    this.reserved = config.idun.reserved_for_talker;
    this.running = 0;
    this.runningByRole = {};
    this.waiting = []; // {priority, seq, role, start, reject}
    this.seq = 0;
    this.failuresInRow = 0;
    this.state = 'available';
    this.probeTimer = null;
    this.inFlight = new Set();
  }

  /**
   * Makes one model call through the queue.
   * @param {string} role a key of config.roles
   * @param {object} request the body sent to the model, without the model name unless overriding it
   * @param {{kind?:'chat'|'embed', model?:string, event_id?:number}} [o]
   */
  async call(role, request, o = {}) {
    const r = this.config.roles[role];
    if (!r) throw new Error(`Unknown role "${role}"`);
    const model = o.model ?? r.model;
    const body = { model, ...request };
    const delays = this.config.queue.retry_delays_ms;
    for (let attempt = 1; ; attempt++) {
      if (this.closed) throw new Error('Queue closed');
      if (this.state === 'unavailable') throw new ModelsUnavailableError();
      await this.#acquire(role, r.priority);
      let res;
      try {
        res = await this.#attempt(role, body, r.timeout_s * 1000, attempt, o);
      } catch (err) {
        if (err instanceof ModelsUnavailableError || this.state === 'unavailable') throw new ModelsUnavailableError();
        if (!isRetryable(err) || attempt > delays.length) throw err;
        await this.sleep(delays[attempt - 1]);
        continue;
      } finally {
        this.#release(role);
      }
      return res;
    }
  }

  /** What the status page shows. */
  stats() {
    const queued = {};
    for (const w of this.waiting) queued[w.role] = (queued[w.role] ?? 0) + 1;
    return { state: this.state, running: this.running, runningByRole: { ...this.runningByRole }, queued, failuresInRow: this.failuresInRow };
  }

  stop() { clearTimeout(this.probeTimer); this.probeTimer = null; }

  /** Stops probing, aborts running calls and fails waiting ones. For shutdown and tests. */
  close() {
    this.stop();
    this.closed = true;
    for (const w of this.waiting.splice(0)) w.reject(new Error('Queue closed'));
    for (const ac of this.inFlight) ac.abort(new Error('Queue closed'));
  }

  // ---- slots ----------------------------------------------------------------

  #limitFor(role) { return role === 'talker' ? this.max : this.max - this.reserved; }

  #acquire(role, priority) {
    return new Promise((resolve, reject) => {
      this.waiting.push({ priority, seq: this.seq++, role, start: () => { this.#take(role); resolve(); }, reject });
      this.waiting.sort((a, b) => a.priority - b.priority || a.seq - b.seq);
      this.#pump();
    });
  }

  #take(role) { this.running++; this.runningByRole[role] = (this.runningByRole[role] ?? 0) + 1; }

  #release(role) {
    this.running--;
    if (--this.runningByRole[role] === 0) delete this.runningByRole[role];
    this.#pump();
  }

  #pump() {
    // Highest priority first. A waiting non-Talker call never takes the Talker's slot,
    // but a lower-priority Talker call may still pass it.
    for (let i = 0; i < this.waiting.length && this.running < this.max;) {
      const w = this.waiting[i];
      if (this.running < this.#limitFor(w.role)) { this.waiting.splice(i, 1); w.start(); } else i++;
    }
  }

  // ---- one attempt ------------------------------------------------------------

  async #attempt(role, body, timeoutMs, attempt, o) {
    const started = this.now();
    const realTime = new Date(started).toISOString();
    let firstToken = null;
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(new Error(`Timed out after ${timeoutMs} ms`)), timeoutMs);
    this.inFlight.add(ac);
    try {
      const fn = o.kind === 'embed' ? this.transport.embed : this.transport.chat;
      const res = await Promise.race([
        fn.call(this.transport, body, { signal: ac.signal, onFirstToken: () => { firstToken ??= this.now() - started; } }),
        new Promise((_, rej) => ac.signal.addEventListener('abort', () => rej(ac.signal.reason), { once: true })),
      ]);
      const total = this.now() - started;
      this.#record({ role, model: body.model, attempt, status: 'ok', first_token_ms: firstToken, total_ms: total, request: body, response: res, event_id: o.event_id, real_time: realTime });
      this.#succeeded();
      return { ...res, first_token_ms: firstToken, total_ms: total, attempt };
    } catch (err) {
      const status = this.closed ? 'closed' : ac.signal.aborted ? 'timeout' : 'error';
      if (this.closed) { this.#record({ role, model: body.model, attempt, status, first_token_ms: firstToken, total_ms: this.now() - started, request: body, response: null, error: 'queue closed', event_id: o.event_id, real_time: realTime }); throw err; }
      this.#record({ role, model: body.model, attempt, status, first_token_ms: firstToken, total_ms: this.now() - started, request: body, response: null, error: String(err?.message ?? err), event_id: o.event_id, real_time: realTime });
      if (isRetryable(err)) this.#failed();
      throw err;
    } finally {
      clearTimeout(timer);
      this.inFlight.delete(ac);
    }
  }

  #record(c) {
    try { this.log?.appendModelCall(c); } catch (e) { console.error('[queue] could not log a model call:', e.message); }
  }

  // ---- available / unavailable ------------------------------------------------

  #succeeded() {
    this.failuresInRow = 0;
    if (this.state !== 'available') this.#setState('available');
  }

  #failed() {
    this.failuresInRow++;
    if (this.state === 'available' && this.failuresInRow >= this.config.queue.unavailable_after_failures) this.#setState('unavailable');
  }

  #setState(state) {
    this.state = state;
    try { this.log?.append({ source: 'queue', kind: state === 'available' ? 'models_available' : 'models_unavailable', details: { failures_in_row: this.failuresInRow } }); } catch { /* logging must not stop the queue */ }
    this.onState?.(state);
    if (state === 'unavailable') {
      for (const w of this.waiting.splice(0)) w.reject(new ModelsUnavailableError());
      this.#scheduleProbe();
    } else {
      this.stop();
    }
  }

  #scheduleProbe() {
    clearTimeout(this.probeTimer);
    this.probeTimer = setTimeout(async () => {
      const ac = new AbortController();
      const t = setTimeout(() => ac.abort(), 15000);
      try { await this.transport.probe({ signal: ac.signal }); this.#succeeded(); } catch { this.#scheduleProbe(); } finally { clearTimeout(t); }
    }, this.config.queue.probe_every_s * 1000);
    this.probeTimer.unref?.();
  }
}
