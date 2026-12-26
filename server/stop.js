// Stops one server, or all running ones, through RCON so the world is saved first.
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig, lifeConfig } from '../config/load.js';
import { rconFor } from './paper.js';

/** @returns {Promise<boolean>} whether a running server was stopped */
export async function stopServer(config, name) {
  const life = lifeConfig(config, name);
  if (life.guest) return false; // the server belongs to the world's own life; stopping a guest leaves it running
  if (!existsSync(path.join(life.dir, 'server.pid'))) return false;
  let rcon;
  try { rcon = await rconFor(config.server, life); } catch { return false; }
  try { await rcon.command('stop'); } catch { /* closes while stopping */ } finally { rcon.close(); }
  for (let i = 0; i < 120 && existsSync(path.join(life.dir, 'server.pid')); i++) await new Promise((r) => setTimeout(r, 500));
  return true;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const config = loadConfig();
  const names = process.argv[2] ? [process.argv[2]] : Object.keys(config.lives);
  for (const n of names) if (await stopServer(config, n)) console.log(`Stopped server "${n}".`);
}
