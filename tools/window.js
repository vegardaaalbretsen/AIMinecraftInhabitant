// npm run window [life] — a local web page that shows what the character is doing and why.
// It only reads: data/<life>/mind.json (written by the mind), status.json (the supervisor) and the event log.
// It listens on 127.0.0.1 only.
import http from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { loadConfig, lifeConfig } from '../config/load.js';

/** Everything the page shows about one life. The control board uses it too. */
export function snapshot(life) {
  const readJson = (f) => { try { return JSON.parse(readFileSync(path.join(life.dataDir, f), 'utf8')); } catch { return null; } };
  const mind = readJson('mind.json');
  const status = readJson('status.json');
  let events = []; let calls = [];
  const dbFile = path.join(life.dataDir, 'life.db');
  if (existsSync(dbFile)) {
    const db = new DatabaseSync(dbFile, { readOnly: true });
    try {
      events = db.prepare('SELECT id, real_time, mc_day, mc_time, source, kind, details, cause_id FROM events ORDER BY id DESC LIMIT 40').all()
        .map((e) => ({ ...e, details: JSON.parse(e.details) }));
      calls = db.prepare("SELECT role, model, status, total_ms, real_time FROM model_calls WHERE real_time > ? ORDER BY id DESC LIMIT 200")
        .all(new Date(Date.now() - 3600_000).toISOString());
    } finally { db.close(); }
  }
  const byRole = {};
  for (const c of calls) {
    const r = byRole[c.role] ?? (byRole[c.role] = { calls: 0, errors: 0, total_ms: [] });
    r.calls++; if (c.status !== 'ok') r.errors++; else r.total_ms.push(c.total_ms);
  }
  for (const r of Object.values(byRole)) { r.median_ms = r.total_ms.sort((a, b) => a - b)[Math.floor(r.total_ms.length / 2)] ?? null; delete r.total_ms; }
  return { life: life.name, mind, status, events, model_calls_last_hour: byRole, now: new Date().toISOString() };
}

export const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Mind window</title>
<style>
:root{color-scheme:light dark;--bg:#f6f5f1;--fg:#1d1d1b;--muted:#6b6a64;--card:#fff;--line:#e2e0d8;--accent:#2f6b4f;--warn:#a5532b}
@media (prefers-color-scheme:dark){:root{--bg:#171715;--fg:#ecebe6;--muted:#9a988f;--card:#22221f;--line:#34332f;--accent:#7cc39c;--warn:#e39a6f}}
body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.45 system-ui,sans-serif}
main{max-width:1100px;margin:0 auto;padding:16px}
h1{font-size:20px;margin:0 0 4px} .muted{color:var(--muted)}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:12px;margin-top:12px}
.card{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:12px 14px}
.card h2{font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);margin:0 0 6px}
.big{font-size:17px;font-weight:600} .why{color:var(--muted);margin-top:4px}
.bar{height:8px;background:var(--line);border-radius:4px;overflow:hidden;margin:2px 0 8px}.bar>i{display:block;height:100%;background:var(--accent)}
.bar.hot>i{background:var(--warn)}
table{width:100%;border-collapse:collapse;font-size:13px} td{padding:3px 6px;border-top:1px solid var(--line);vertical-align:top}
td.k{white-space:nowrap;font-weight:600} code{font-size:12px;word-break:break-word}
.pill{display:inline-block;padding:1px 8px;border-radius:9px;background:var(--line);font-size:12px}
.bad{color:var(--warn)} .ok{color:var(--accent)}
</style></head><body><main>
<h1 id="title">Mind window</h1><div class="muted" id="sub">loading…</div>
<div class="grid">
 <div class="card"><h2>Goal</h2><div class="big" id="goal">–</div><div class="why" id="reason"></div></div>
 <div class="card"><h2>Other open goals</h2><div id="others"></div></div>
 <div class="card"><h2>Mood</h2><div id="mood"></div></div>
 <div class="card"><h2>Plan</h2><ol id="plan" style="margin:0;padding-left:1.4em"></ol></div>
 <div class="card"><h2>Project</h2><div class="big" id="project">–</div><div class="why" id="finish"></div><div class="why" id="step"></div></div>
 <div class="card"><h2>Action</h2><div class="big" id="action">–</div><div class="why" id="last"></div></div>
 <div class="card"><h2>Body</h2><div id="body">–</div></div>
 <div class="card"><h2>Needs</h2><div id="needs">–</div></div>
 <div class="card"><h2>Model queue, last hour</h2><div id="queue">–</div></div>
</div>
<div class="card" style="margin-top:12px"><h2>Last events</h2><table id="events"></table></div>
</main><script>
const esc=(s)=>String(s??'').replace(/[&<>"]/g,(c)=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const $=(id)=>document.getElementById(id);
async function tick(){
  let s; try{ s=await (await fetch('api/state')).json(); }catch{ $('sub').textContent='window server not answering'; return; }
  const m=s.mind||{}, st=s.status||{};
  $('title').textContent='Mind window: '+s.life;
  $('sub').innerHTML='mode <span class="pill">'+esc(m.mode||'no mind')+'</span> · body '+esc(st.state||'?')+(m.safe_since?' · <b class="bad">SAFE MODE since '+esc(m.safe_since)+'</b>':'')+' · updated '+esc(m.updated_at||'never');
  $('goal').textContent=m.goal?.goal||'none yet'; $('reason').textContent=m.goal?.reason?('because: '+m.goal.reason):'';
  $('project').textContent=m.project?.project||'none'; $('finish').textContent=m.project?('finished when: '+JSON.stringify(m.project.finish)+' · '+(m.project.state||'open')):'';
  $('others').textContent=(m.goals||[]).filter(g=>g.id!==m.goal?.id).map(g=>g.goal).join(' | ')||'none'; $('mood').textContent=m.mood?m.mood.word+(m.mood.why.length?' ('+m.mood.why.join('; ')+')':''):'';
  $('plan').innerHTML=(m.plan?.parts||[]).map((p,i)=>'<li>'+(p.done?'<span class="ok">done</span> ':i===m.project?.part&&m.project?.state==='open'?'<b>now</b> ':'')+esc(p.what)+(p.done?' <span class="muted">'+esc(p.done.evidence)+'</span>':'')+'</li>').join('')||'none yet';
  $('step').textContent=m.step?('step: '+m.step.text):'';
  $('action').textContent=m.action?(m.action.skill+' '+JSON.stringify(m.action.args)):'(none running)';
  const r=m.last_result; $('last').innerHTML=r?('last: '+esc(r.skill)+' → '+(r.ok?'<span class="ok">finished</span>':'<span class="bad">'+esc(r.reason)+'</span>')+(r.missing?' ('+esc(r.missing.join(', '))+')':'')):'';
  const w=st.where||m.perception?.where||{};
  $('body').innerHTML='health <b>'+esc(st.health??m.perception?.health)+'</b> · food <b>'+esc(st.food??m.perception?.food)+'</b><br>at '+esc([w.x,w.y,w.z].join(' '))+' · day '+esc(w.mc_day)+' time '+esc(w.mc_time)+(m.home?'<br>home: bed at '+esc([m.home.x,m.home.y,m.home.z].join(' ')):'<br>no home yet')+'<br><span class="muted">inventory: '+esc(Object.entries(m.perception?.inventory||{}).map(([k,v])=>k+' ×'+v).join(', ')||'empty')+'</span>';
  $('needs').innerHTML=Object.entries(m.needs||{}).map(([k,v])=>'<div>'+esc(k)+' <span class="muted">'+esc(v.why)+'</span></div><div class="bar'+(v.level>0.6?' hot':'')+'"><i style="width:'+(v.level*100)+'%"></i></div>').join('')||'–';
  const q=s.model_calls_last_hour; $('queue').innerHTML=(m.queue?'state <b>'+esc(m.queue.state)+'</b><br>':'')+(Object.entries(q).map(([k,v])=>esc(k)+': '+v.calls+' calls, '+v.errors+' errors, median '+esc(v.median_ms)+' ms').join('<br>')||'no calls');
  $('events').innerHTML=s.events.map(e=>'<tr><td class="muted">#'+e.id+'</td><td class="muted">'+esc((e.real_time||'').slice(11,19))+'</td><td class="muted">d'+esc(e.mc_day)+' '+esc(e.mc_time)+'</td><td class="k">'+esc(e.kind)+'</td><td><code>'+esc(JSON.stringify(e.details).slice(0,300))+'</code></td><td class="muted">'+(e.cause_id?'← #'+e.cause_id:'')+'</td></tr>').join('');
}
tick(); setInterval(tick,3000);
</script></body></html>`;

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
const life = lifeConfig(loadConfig(), process.argv[2] || 'dev');
const port = life.window_port ?? 8090;
http.createServer((req, res) => {
  if (req.url === '/api/state') { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(snapshot(life))); return; }
  if (req.url === '/' || req.url === '/index.html') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(PAGE); return; }
  res.writeHead(404); res.end();
}).listen(port, '127.0.0.1', () => console.log(`Mind window for "${life.name}": http://127.0.0.1:${port}/`));
}
