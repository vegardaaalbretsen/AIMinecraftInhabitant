// Minimal Source RCON client, used only by the human's server tools. The mind never gets it.
import net from 'node:net';

const AUTH = 3, COMMAND = 2;

export class Rcon {
  /** @param {{host:string, port:number, password:string, timeoutMs?:number}} o */
  constructor(o) { this.o = { timeoutMs: 10000, ...o }; this.nextId = 1; this.pending = new Map(); this.buf = Buffer.alloc(0); }

  async connect() {
    this.sock = net.createConnection({ host: this.o.host, port: this.o.port });
    await new Promise((res, rej) => { this.sock.once('connect', res); this.sock.once('error', rej); });
    this.sock.on('data', (d) => this.#onData(d));
    this.sock.on('error', (e) => { for (const p of this.pending.values()) p.rej(e); this.pending.clear(); });
    this.sock.on('close', () => { for (const p of this.pending.values()) p.rej(new Error('RCON closed')); this.pending.clear(); });
    const r = await this.#send(AUTH, this.o.password);
    if (r.id === -1) throw new Error('RCON authentication failed');
    return this;
  }

  /** @param {string} command @returns {Promise<string>} */
  async command(command) { return (await this.#send(COMMAND, command)).body; }

  close() { this.sock?.end(); this.sock?.destroy(); }

  #send(type, body) {
    const id = this.nextId++;
    const payload = Buffer.from(body, 'utf8');
    const p = Buffer.alloc(14 + payload.length);
    p.writeInt32LE(10 + payload.length, 0); p.writeInt32LE(id, 4); p.writeInt32LE(type, 8);
    payload.copy(p, 12); // two trailing zero bytes already present
    return new Promise((res, rej) => {
      const t = setTimeout(() => { this.pending.delete(id); rej(new Error(`RCON timeout: ${body}`)); }, this.o.timeoutMs);
      this.pending.set(id, { res: (v) => { clearTimeout(t); res(v); }, rej: (e) => { clearTimeout(t); rej(e); } });
      this.sock.write(p);
    });
  }

  #onData(d) {
    this.buf = Buffer.concat([this.buf, d]);
    while (this.buf.length >= 4) {
      const len = this.buf.readInt32LE(0);
      if (this.buf.length < 4 + len) return;
      const id = this.buf.readInt32LE(4);
      const body = this.buf.toString('utf8', 12, 4 + len - 2);
      this.buf = this.buf.subarray(4 + len);
      // A failed login answers with id -1; hand it to the oldest waiter.
      const key = id === -1 ? this.pending.keys().next().value : id;
      const p = this.pending.get(key);
      if (p) { this.pending.delete(key); p.res({ id, body }); }
    }
  }
}
