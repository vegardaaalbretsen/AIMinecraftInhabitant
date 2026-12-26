// The one place that reads config/config.json. Secrets come from .env and are never logged.
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** @returns {any} the parsed configuration */
export function loadConfig(file = path.join(ROOT, 'config', 'config.json')) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

/** Loads .env into process.env once, without printing anything from it. */
export function loadEnv(file = path.join(ROOT, '.env')) {
  if (existsSync(file)) process.loadEnvFile(file);
}

/** @param {string} life */
export function lifeConfig(config, life) {
  const l = config.lives[life];
  if (!l) throw new Error(`Unknown life "${life}". Known: ${Object.keys(config.lives).join(', ')}`);
  // A life with "world" joins another life's server and world, and keeps only its own data.
  if (l.world) {
    const host = config.lives[l.world];
    if (!host || host.world) throw new Error(`Life "${life}" joins world "${l.world}", which is not a life with its own server`);
    return { name: life, ...l, port: host.port, rcon_port: host.rcon_port, guest: true,
      dir: path.join(ROOT, 'worlds', l.world), dataDir: path.join(ROOT, 'data', life) };
  }
  return { name: life, ...l, dir: path.join(ROOT, 'worlds', life), dataDir: path.join(ROOT, 'data', life) };
}
