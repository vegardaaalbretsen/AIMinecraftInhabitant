// npm run stop [life] — stops the lives cleanly, then saves and stops their servers.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { loadConfig, lifeConfig } from '../config/load.js';
import { alive, LOCK_FILE, STOP_FILE } from '../mind/life.js';
import { stopServer } from '../server/stop.js';

const config = loadConfig();
const names = process.argv[2] ? [process.argv[2]] : Object.keys(config.lives);
for (const name of names) {
  const life = lifeConfig(config, name);
  const lock = path.join(life.dataDir, LOCK_FILE);
  if (existsSync(lock) && alive(readFileSync(lock, 'utf8').trim())) {
    writeFileSync(path.join(life.dataDir, STOP_FILE), new Date().toISOString());
    for (let i = 0; i < 60 && existsSync(lock); i++) await new Promise((r) => setTimeout(r, 500));
    console.log(existsSync(lock) ? `Life "${name}" did not stop within 30 s.` : `Stopped life "${name}".`);
  }
}
for (const name of names) if (await stopServer(config, name)) console.log(`Saved and stopped server "${name}".`);
