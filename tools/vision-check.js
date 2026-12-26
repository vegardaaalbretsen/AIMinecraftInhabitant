// npm run vision:check [-- <model>] — does a model take images? Sends one small picture with a known answer
// (left half red, right half blue, a yellow square in the top left) through the model queue, and checks the answer.
// Two calls at most (the build critic, or the model given). Logged in data/_measure like npm run measure.
import { deflateSync } from 'node:zlib';
import path from 'node:path';
import { ROOT, loadConfig, loadEnv } from '../config/load.js';
import { IdunTransport } from '../mind/idun.js';
import { ModelQueue } from '../mind/queue.js';
import { EventLog } from '../mind/log.js';

/** A PNG from a function (x, y) -> [r, g, b]. */
export function png(w, h, pixel) {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    for (let x = 0; x < w; x++) { const [r, g, b] = pixel(x, y); raw.set([r, g, b], y * (w * 3 + 1) + 1 + x * 3); }
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))) {
  loadEnv();
  const config = loadConfig();
  const model = process.argv[2] ?? config.roles.build_critic.model;
  const image = png(128, 128, (x, y) => (x < 40 && y < 40 && x > 8 && y > 8 ? [255, 220, 0] : x < 64 ? [220, 20, 20] : [20, 40, 220]));
  const transport = new IdunTransport({ baseUrl: config.idun.base_url, apiKey: process.env[config.idun.key_env] });
  const log = new EventLog(path.join(ROOT, 'data', '_measure', 'life.db'), { lifeId: '_measure' });
  const queue = new ModelQueue({ config: { ...config, queue: { ...config.queue, retry_delays_ms: [], unavailable_after_failures: 1e9 } }, transport, log });
  const t0 = Date.now();
  try {
    const res = await queue.call('build_critic', {
      messages: [{ role: 'user', content: [
        { type: 'text', text: 'Look at the picture. Answer with JSON only: {"left_colour": ..., "right_colour": ..., "small_square_colour": ..., "small_square_corner": ...}' },
        { type: 'image_url', image_url: { url: `data:image/png;base64,${image.toString('base64')}` } },
      ] }],
      max_tokens: 4000, temperature: 0,
    }, { model });
    const text = String(res.text ?? '').toLowerCase();
    const ok = text.includes('red') && text.includes('blue') && text.includes('yellow') && /top.?left|upper.?left/.test(text);
    console.log(`${model}: ${ok ? 'SEES the picture' : 'did not describe it correctly'} in ${Date.now() - t0} ms`);
    console.log(`answer: ${String(res.text).slice(0, 400)}`);
  } catch (e) {
    console.log(`${model}: FAILED: ${String(e.message).slice(0, 400)}`);
  }
  process.exit(0);
}
