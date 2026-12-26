// npm run capacity -- <life> [life...] [--minutes N]
// Samples memory and processor load of each running life's server, supervisor and body,
// and of the whole computer, for N minutes (default 3). Start the servers and lives first.
// Writes docs/measurements/<date>-capacity-<n>.json and prints a table.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROOT, loadConfig, lifeConfig } from '../config/load.js';

const args = process.argv.slice(2);
const minutes = Number(args.includes('--minutes') ? args[args.indexOf('--minutes') + 1] : 3);
const lives = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--minutes');
if (!lives.length) { console.error('Name the lives to measure, e.g. npm run capacity -- test test2'); process.exit(1); }
const config = loadConfig();

/** pid -> {cpu seconds, working set bytes} for the given pids, from PowerShell. */
function sampleProcs(pids) {
  const out = execFileSync('powershell', ['-NoProfile', '-Command',
    `Get-Process -Id ${pids.join(',')} -ErrorAction SilentlyContinue | Select-Object Id,CPU,WorkingSet64 | ConvertTo-Json -Compress`], { encoding: 'utf8' });
  const list = out.trim() ? [].concat(JSON.parse(out)) : [];
  return Object.fromEntries(list.map((p) => [p.Id, { cpu: p.CPU ?? 0, mem: p.WorkingSet64 }]));
}
const systemCpu = () => os.cpus().reduce((a, c) => { for (const [k, v] of Object.entries(c.times)) a[k] = (a[k] ?? 0) + v; return a; }, {});

const procs = [];
for (const name of lives) {
  const life = lifeConfig(config, name);
  const serverPid = existsSync(path.join(life.dir, 'server.pid')) ? Number(readFileSync(path.join(life.dir, 'server.pid'), 'utf8')) : null;
  const status = existsSync(path.join(life.dataDir, 'status.json')) ? JSON.parse(readFileSync(path.join(life.dataDir, 'status.json'), 'utf8')) : {};
  if (!serverPid || !status.body_pid) { console.error(`Life "${name}" is not fully running (server pid ${serverPid}, body pid ${status.body_pid}).`); process.exit(1); }
  procs.push({ life: name, role: 'server (java)', pid: serverPid }, { life: name, role: 'supervisor', pid: status.supervisor_pid }, { life: name, role: 'body', pid: status.body_pid });
}

const pids = procs.map((p) => p.pid);
const cores = os.cpus().length;
const samples = [];
const t0 = Date.now();
let prev = { t: Date.now(), procs: sampleProcs(pids), sys: systemCpu() };
console.log(`Sampling ${lives.join(', ')} every 10 s for ${minutes} min on ${cores} logical cores...`);
while (Date.now() - t0 < minutes * 60_000) {
  await new Promise((r) => setTimeout(r, 10_000));
  const now = { t: Date.now(), procs: sampleProcs(pids), sys: systemCpu() };
  const dt = (now.t - prev.t) / 1000;
  const busy = (s) => s.user + s.nice + s.sys + s.irq;
  const sysTotal = Object.values(now.sys).reduce((a, b) => a + b, 0) - Object.values(prev.sys).reduce((a, b) => a + b, 0);
  samples.push({
    at: new Date(now.t).toISOString(),
    system_cpu_pct: +(100 * (busy(now.sys) - busy(prev.sys)) / sysTotal).toFixed(1),
    system_free_mb: Math.round(os.freemem() / 2 ** 20),
    procs: procs.map((p) => ({ ...p,
      alive: !!now.procs[p.pid],
      cpu_pct_of_machine: now.procs[p.pid] && prev.procs[p.pid] ? +(100 * (now.procs[p.pid].cpu - prev.procs[p.pid].cpu) / dt / cores).toFixed(2) : null,
      mem_mb: now.procs[p.pid] ? Math.round(now.procs[p.pid].mem / 2 ** 20) : null })),
  });
  prev = now;
  process.stdout.write('.');
}

const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const max = (a) => (a.length ? Math.max(...a) : null);
const rows = procs.map((p) => {
  const s = samples.map((x) => x.procs.find((q) => q.pid === p.pid));
  return { ...p, cpu_avg: +avg(s.map((x) => x.cpu_pct_of_machine).filter((v) => v != null)).toFixed(2), cpu_max: max(s.map((x) => x.cpu_pct_of_machine).filter((v) => v != null)), mem_max_mb: max(s.map((x) => x.mem_mb).filter((v) => v != null)), always_alive: s.every((x) => x.alive) };
});
const summary = {
  lives, minutes, cores, total_mem_mb: Math.round(os.totalmem() / 2 ** 20),
  system_cpu_avg_pct: +avg(samples.map((s) => s.system_cpu_pct)).toFixed(1), system_cpu_max_pct: max(samples.map((s) => s.system_cpu_pct)),
  system_free_min_mb: Math.min(...samples.map((s) => s.system_free_mb)),
  our_mem_mb: rows.reduce((a, r) => a + (r.mem_max_mb ?? 0), 0), our_cpu_avg_pct: +rows.reduce((a, r) => a + r.cpu_avg, 0).toFixed(1),
};
console.log('\n');
for (const r of rows) console.log(`${r.life.padEnd(6)} ${r.role.padEnd(14)} cpu avg ${String(r.cpu_avg).padStart(5)} %  max ${String(r.cpu_max).padStart(5)} %  mem max ${String(r.mem_max_mb).padStart(5)} MB${r.always_alive ? '' : '  (DIED during sampling)'}`);
console.log(`\nAll of ours: ${summary.our_mem_mb} MB, ${summary.our_cpu_avg_pct} % of the machine on average.`);
console.log(`Whole machine: cpu avg ${summary.system_cpu_avg_pct} % (max ${summary.system_cpu_max_pct} %), lowest free memory ${summary.system_free_min_mb} of ${summary.total_mem_mb} MB.`);
const dir = path.join(ROOT, 'docs', 'measurements');
mkdirSync(dir, { recursive: true });
const file = path.join(dir, `${new Date().toISOString().slice(0, 10)}-capacity-${lives.length}.json`);
writeFileSync(file, JSON.stringify({ summary, rows, samples }, null, 2));
console.log(`Wrote ${file}`);
