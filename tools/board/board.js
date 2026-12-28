// npm run board — the control board: start and stop servers and people with buttons, and read their terminals.
// It listens on 127.0.0.1 only and refuses requests from other web pages, because its command box is an operator.
import http from 'node:http';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../../config/load.js';
import { snapshot, PAGE as MIND_PAGE } from '../window.js';
import { Ask, createControl } from './control.js';
import { plansOf } from './plans.js';
import { thoughtInFull, thoughtsOf } from './thoughts.js';

/** Only this board's own page may ask for anything, and only it may change something. */
export function allowed(req, port) {
  const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
  if (!hosts.includes(req.headers.host)) return false;
  if (req.method === 'GET') return true;
  return req.method === 'POST' && req.headers.origin === `http://${req.headers.host}`
    && /^application\/json\b/.test(req.headers['content-type'] ?? '');
}

async function body(req) {
  let s = '';
  for await (const chunk of req) { s += chunk; if (s.length > 10_000) throw new Error('Request too large'); }
  const v = JSON.parse(s || '{}');
  if (!v || typeof v !== 'object') throw new Error('Bad request');
  return v;
}

export function createBoard(control, port) {
  return http.createServer(async (req, res) => {
    const send = (code, type, data) => {
      res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-security-policy': "frame-ancestors 'self'" });
      res.end(data);
    };
    const json = (code, data) => send(code, 'application/json', JSON.stringify(data));
    if (!allowed(req, port)) { json(403, { error: 'Refused' }); return; }
    try {
      const url = new URL(req.url, 'http://board');
      const p = url.pathname;
      if (req.method === 'GET') {
        if (p === '/') return send(200, 'text/html; charset=utf-8', readFileSync(new URL('./page.html', import.meta.url)));
        if (p === '/api/state') return json(200, await control.state());
        if (p === '/api/terminal') {
          const q = url.searchParams;
          const from = q.has('from') ? Number(q.get('from')) : null;
          if (from !== null && !(Number.isSafeInteger(from) && from >= 0)) throw new Error('Bad position');
          return json(200, control.terminal(q.get('kind'), q.get('name'), q.get('view'), q.get('source'), from));
        }
        if (p === '/api/thoughts' || p === '/api/thought') {
          const q = url.searchParams; if (!control.people.includes(q.get('name'))) throw new Error('Nobody has that name');
          const life = control.resolve(q.get('name')); if (p === '/api/thoughts') return json(200, thoughtsOf(life, { before: q.get('before'), part: q.get('part') }));
          const full = thoughtInFull(life, Number(q.get('id'))); return full ? json(200, full) : json(404, { error: 'That thought is not in the log' });
        }
        if (p === '/api/plans') { const n = url.searchParams.get('name'); if (!control.people.includes(n)) throw new Error('Nobody has that name'); return json(200, plansOf(control.resolve(n))); }
        const mind = p.match(/^\/mind\/([\w-]+)\/(api\/state)?$/);
        if (mind && control.people.includes(mind[1])) {
          return mind[2] ? json(200, snapshot(control.resolve(mind[1]))) : send(200, 'text/html; charset=utf-8', MIND_PAGE);
        }
        return json(404, { error: 'Not found' });
      }
      const b = await body(req);
      const answers = b.answers ?? {};
      if (p === '/api/server/start') await control.startServer(b.name, answers);
      else if (p === '/api/server/stop') await control.stopServer(b.name, answers);
      else if (p === '/api/server/command') return json(200, { answer: await control.command(b.name, b.command) });
      else if (p === '/api/person/start') await control.startPerson(b.name, answers);
      else if (p === '/api/person/stop') await control.stopPerson(b.name);
      else return json(404, { error: 'Not found' });
      return json(200, { ok: true });
    } catch (e) {
      if (e instanceof Ask) return json(409, { ask: e.message, options: e.options });
      return json(400, { error: e.message });
    }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const config = loadConfig();
  const port = config.board.port;
  createBoard(createControl(config), port)
    .on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `Port ${port} is taken. The board may already be open: http://127.0.0.1:${port}/` : e.message); process.exit(1); })
    .listen(port, '127.0.0.1', () => console.log(`Control board: http://127.0.0.1:${port}/\nClosing this window closes only the board. Servers and people keep running.`));
}
