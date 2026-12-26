// npm run server:settings [life] — reads every setting back from the running server and compares it with the plan.
import { loadConfig, lifeConfig } from '../config/load.js';
import { readBack } from './paper.js';

const config = loadConfig();
const life = lifeConfig(config, process.argv[2] || 'test');
const rows = await readBack(config.server, life);
const w = Math.max(...rows.map((r) => r.name.length));
for (const r of rows) console.log(`${r.ok ? 'OK  ' : 'FAIL'} ${r.name.padEnd(w)}  expected ${r.expected.padEnd(8)} got ${r.actual}`);
const bad = rows.filter((r) => !r.ok).length;
console.log(bad ? `${bad} setting(s) differ.` : 'All settings match.');
process.exit(bad ? 1 : 0);
