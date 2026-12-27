// Builds server/plugin into a plugin jar with the JDK from config, against the Paper API the server downloaded
// itself (in a world's libraries folder). Nothing is downloaded. Our own code only: see WorldRules.java.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, statSync, rmSync, copyFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const PLUGIN_JAR = 'inhabitant-rules.jar';

const jarsUnder = (dir) => (existsSync(dir) ? readdirSync(dir, { recursive: true }).filter((f) => String(f).endsWith('.jar')).map((f) => path.join(dir, String(f))) : []);
const newest = (files) => Math.max(0, ...files.map((f) => statSync(f).mtimeMs));

/**
 * Makes sure `<life.dir>/plugins/inhabitant-rules.jar` is built from the current source.
 * @returns {'built'|'current'|'no_libraries'} 'no_libraries' on a world's very first start, before Paper has unpacked its libraries
 */
export function ensurePlugin(server, life) {
  const libs = jarsUnder(path.join(life.dir, 'libraries'));
  if (!libs.some((f) => f.includes('paper-api'))) return 'no_libraries';
  const target = path.join(life.dir, 'plugins', PLUGIN_JAR);
  const sources = [path.join(HERE, 'plugin.yml'), ...readdirSync(path.join(HERE, 'src'), { recursive: true }).filter((f) => String(f).endsWith('.java')).map((f) => path.join(HERE, 'src', String(f)))];
  if (existsSync(target) && statSync(target).mtimeMs >= newest(sources)) return 'current';
  const bin = path.dirname(server.java);
  const exe = (n) => path.join(bin, process.platform === 'win32' ? `${n}.exe` : n);
  const out = path.join(HERE, 'build');
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  execFileSync(exe('javac'), ['--release', '21', '-nowarn', '-d', out, '-cp', libs.join(path.delimiter), ...sources.filter((s) => s.endsWith('.java'))], { stdio: 'pipe', windowsHide: true });
  copyFileSync(path.join(HERE, 'plugin.yml'), path.join(out, 'plugin.yml'));
  mkdirSync(path.dirname(target), { recursive: true });
  execFileSync(exe('jar'), ['--create', '--file', target, '-C', out, '.'], { stdio: 'pipe', windowsHide: true });
  return 'built';
}
