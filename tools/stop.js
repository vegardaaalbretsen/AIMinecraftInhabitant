// npm run stop             — stops every life cleanly, then saves and stops every server.
// npm run stop -- <life>   — stops only that life. Its server keeps running, so it can be started again at once.
// npm run stop -- <life> --server — stops that life, then saves and stops its server (never a host's server
//                            for a guest life; stopping that server also disconnects every life in that world).
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { loadConfig, lifeConfig } from '../config/load.js';
import { alive, LOCK_FILE, STOP_FILE } from '../mind/life.js';
import { stopServer } from '../server/stop.js';

const config = loadConfig();
const args = process.argv.slice(2);
const one = args.find((a) => !a.startsWith('--'));
const names = one ? [one] : Object.keys(config.lives);
const servers = !one || args.includes('--server');
for (const name of names) {
  const life = lifeConfig(config, name);
  const lock = path.join(life.dataDir, LOCK_FILE);
  if (existsSync(lock) && alive(readFileSync(lock, 'utf8').trim())) {
    writeFileSync(path.join(life.dataDir, STOP_FILE), new Date().toISOString());
    for (let i = 0; i < 60 && existsSync(lock); i++) await new Promise((r) => setTimeout(r, 500));
    console.log(existsSync(lock) ? `Life "${name}" did not stop within 30 s.` : `Stopped life "${name}".`);
  } else console.log(`Life "${name}" was not running.`);
}
if (servers) {
  for (const name of names) if (await stopServer(config, name)) console.log(`Saved and stopped server "${name}".`);
} else {
  console.log(`The server keeps running. To stop it too: npm run stop -- ${one} --server`);
}
