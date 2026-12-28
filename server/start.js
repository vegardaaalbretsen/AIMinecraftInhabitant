// npm run server [life]  — sets up and runs one Paper server in this terminal. Ctrl+C or `npm run stop` saves and stops it.
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { loadConfig, lifeConfig } from '../config/load.js';
import * as paper from './paper.js';
import { ensurePlugin } from './plugin/build.js';
import { installDatapack } from './datapack.js';

const config = loadConfig();
const life = lifeConfig(config, process.argv[2] || 'test');
const server = config.server;
if (life.guest) {
  console.error(`"${life.name}" lives in the "${life.world}" world. Start that server: npm run server -- ${life.world}`);
  process.exit(2);
}
mkdirSync(life.dir, { recursive: true });

const jar = await paper.ensureJar(server);
if (!paper.eulaAccepted(life)) {
  console.error(`\nThe Minecraft EULA is not accepted for "${life.name}".`);
  console.error(`Read https://aka.ms/MinecraftEULA. If you accept it, open\n  ${path.join(life.dir, 'eula.txt')}\nand change eula=false to eula=true. Then run this again.`);
  process.exit(2);
}
paper.writeProperties(server, life);
installDatapack(life);
const plugin = ensurePlugin(server, life);
if (plugin === 'built') console.log('[setup] Built the InhabitantRules plugin (creepers break no blocks).');

async function runOnce() {
  const { child, ready } = paper.launch(server, life, jar);
  await ready;
  return child;
}

async function stopChild(child) {
  const rcon = await paper.rconFor(server, life);
  try { await rcon.command('stop'); } catch { /* the connection closes as it stops */ } finally { rcon.close(); }
  await new Promise((r) => child.once('exit', r));
}

let child = await runOnce();
// What the human types in this window goes to the server console, like `op <name>`.
process.stdin.on('data', (d) => { try { child.stdin.write(d); } catch { /* server is restarting */ } });
// On the first start Paper writes its own config. Set anti-xray, and restart if it changed.
// On the first start Paper also unpacks the libraries the plugin is built against.
const pluginLate = plugin === 'no_libraries' && ensurePlugin(server, life) === 'built';
if (pluginLate) console.log('[setup] Built the InhabitantRules plugin (creepers break no blocks).');
if ((existsSync(paper.paperWorldDefaults(life)) && paper.applyAntiXray(server, life)) || pluginLate) {
  console.log('[setup] Settings or plugins changed; restarting so Paper loads them.');
  await stopChild(child);
  child = await runOnce();
}
{
  const rcon = await paper.rconFor(server, life);
  try { await paper.applyWorldRules(server, rcon, life); } finally { rcon.close(); }
}
console.log(`[setup] Server "${life.name}" is ready on ${server.host}:${life.port}. Check it with: npm run server:settings -- ${life.name}`);

let stopping = false;
const shutdown = async () => {
  if (stopping) return; stopping = true;
  console.log('[setup] Stopping and saving...');
  try { await stopChild(child); } catch (e) { console.error(e.message); }
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
child.once('exit', (code) => {
  rmSync(path.join(life.dir, 'server.pid'), { force: true });
  console.log(`[setup] Server exited with code ${code}.`);
  process.exit(code ?? 0);
});
