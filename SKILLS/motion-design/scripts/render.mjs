#!/usr/bin/env node
// Deterministic HTML composition renderer: seek -> capture -> accumulate -> encode.
// Node 22+, a Chromium-family browser, and ffmpeg on PATH. No npm dependencies.
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import zlib from 'node:zlib';

// ---------- PNG codec and sample accumulation (shared with worker threads) ----------

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function decodePng(buf) {
  let offset = 8;
  let width = 0;
  let height = 0;
  let channels = 0;
  const idat = [];
  while (offset < buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.toString('ascii', offset + 4, offset + 8);
    const data = buf.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      channels = { 0: 1, 2: 3, 4: 2, 6: 4 }[data[9]];
      if (data[8] !== 8 || data[12] !== 0 || channels !== 3 && channels !== 4) throw new Error('expected 8-bit non-interlaced RGB(A) PNG');
    }
    if (type === 'IDAT') idat.push(data);
    offset += 12 + length;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const px = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const src = y * (stride + 1) + 1;
    const row = y * stride;
    const up = row - stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? px[row + x - channels] : 0;
      const b = y ? px[up + x] : 0;
      let v = raw[src + x];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const c = y && x >= channels ? px[up + x - channels] : 0;
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      px[row + x] = v & 255;
    }
  }
  return { width, height, channels, px };
}

function encodePng(width, height, channels, depth, pixels) {
  const bytes = depth / 8;
  const stride = width * channels * bytes;
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) pixels.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  const chunk = (type, data) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(data.length, 0);
    head.write(type, 4, 'ascii');
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
    return Buffer.concat([head, data, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = depth;
  ihdr[9] = channels === 4 ? 6 : 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 1 })), chunk('IEND', Buffer.alloc(0))]);
}

const srgbToLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const linearToSrgb = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const LUT_BITS = 18;
const DECODE = { linear: Float32Array.from({ length: 256 }, (_, i) => srgbToLinear(i / 255)), srgb: Float32Array.from({ length: 256 }, (_, i) => i / 255) };
const encodeTables = new Map();
function encodeTable(linear, depth) {
  const key = `${linear}:${depth}`;
  if (!encodeTables.has(key)) {
    const size = 1 << LUT_BITS;
    const max = depth === 16 ? 65535 : 255;
    const table = depth === 16 ? new Uint16Array(size) : new Uint8Array(size);
    for (let i = 0; i < size; i++) table[i] = Math.round((linear ? linearToSrgb(i / (size - 1)) : i / (size - 1)) * max);
    encodeTables.set(key, table);
  }
  return encodeTables.get(key);
}

// Average equally weighted samples (premultiplied, in linear or sRGB space), box-downscale by `scale`, encode PNG.
function accumulate({ pngs, scale, linear, alpha, depth }) {
  const decode = linear ? DECODE.linear : DECODE.srgb;
  let width = 0;
  let height = 0;
  let sum = null;
  for (const buf of pngs) {
    const img = decodePng(Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength));
    if (!sum) {
      width = img.width / scale;
      height = img.height / scale;
      if (!Number.isInteger(width) || !Number.isInteger(height)) throw new Error('capture size is not a multiple of --scale');
      sum = new Float32Array(width * height * 4);
    }
    const { px, channels } = img;
    const inWidth = img.width;
    for (let y = 0; y < img.height; y++) {
      const outRow = ((y / scale) | 0) * width;
      for (let x = 0; x < inWidth; x++) {
        const i = (y * inWidth + x) * channels;
        const o = (outRow + ((x / scale) | 0)) * 4;
        const a = channels === 4 ? px[i + 3] / 255 : 1;
        sum[o] += decode[px[i]] * a;
        sum[o + 1] += decode[px[i + 1]] * a;
        sum[o + 2] += decode[px[i + 2]] * a;
        sum[o + 3] += a;
      }
    }
  }
  const outChannels = alpha ? 4 : 3;
  const table = encodeTable(linear, depth);
  const top = (1 << LUT_BITS) - 1;
  const weight = 1 / (pngs.length * scale * scale);
  const out = Buffer.alloc(width * height * outChannels * (depth / 8));
  const write = depth === 16 ? (i, v) => out.writeUInt16BE(v, i * 2) : (i, v) => { out[i] = v; };
  for (let p = 0, o = 0; p < width * height; p++, o += 4) {
    const coverage = sum[o + 3];
    const inv = coverage > 0 ? 1 / coverage : 0;
    const base = p * outChannels;
    for (let c = 0; c < 3; c++) write(base + c, table[Math.min(top, Math.round(sum[o + c] * inv * top))]);
    if (alpha) write(base + 3, depth === 16 ? Math.round(coverage * weight * 65535) : Math.round(coverage * weight * 255));
  }
  return encodePng(width, height, outChannels, depth, out);
}

if (!isMainThread) {
  parentPort.on('message', ({ id, job }) => {
    try {
      fs.writeFileSync(job.out, accumulate(job));
      parentPort.postMessage({ id });
    } catch (error) {
      parentPort.postMessage({ id, error: error.message });
    }
  });
}

// ---------- CLI ----------

function cli() {
  const USAGE = `Usage: node render.mjs <composition.html> [options]

Modes (default renders a video):
  --serve                Serve the project over http://127.0.0.1 for live preview (Ctrl+C to stop)
  --stills <frames>      Comma list of frame numbers; writes PNG stills into --out (a directory)
  --analyze              Seek every frame without capture; write a motion and energy report (JSON)

Output:
  --out <path>           .mp4 | .mov (ProRes) | .webm (VP9) | .gif | directory (PNG sequence)
                         Default: <composition dir>/renders/<name>.mp4
  --codec <c>            For .mp4: h264 (default) | hevc (10-bit, hvc1) | av1 (10-bit)
  --chroma <c>           420 (default) | 444 (H.264 High 4:4:4, controlled playback only)
  --quality <q>          final (default) | draft (no blur, scale 1, fast encode)
  --frames <a:b>         Render frames a (inclusive) to b (exclusive)
  --transparent          Keep alpha (.mov ProRes 4444, .webm VP9, PNG sequence)
  --audio <file>         Mux audio, padded or trimmed to the video length
  --crf <n> --preset <p> Encoder overrides

Look:
  --blur <samples>       Motion blur: maximum samples per frame, rounded up to a power of two (0 = off)
  --blur-mode <mode>     adaptive (default: sample count follows measured motion, ~1.5 px steps) | fixed
  --shutter <degrees>    Shutter angle, default 180; 0 turns blur off (stepped, glitch)
  --phase <degrees>      Shutter phase, default -shutter/2 (exposure centered on the frame)
  --blend <space>        linear (default, physically correct light) | srgb (After Effects 8-bpc look)
  --scale <n>            Supersampling: capture at n x resolution (integer 1-4), box-downscale in linear light

Runtime:
  --workers <n>          Parallel browsers/pages (default 4)
  --browser <path>       Browser binary (default: chrome-headless-shell if found, else Chrome/Edge); or MOTION_BROWSER
  --capture <mode>       auto (default) | beginframe (headless shell, atomic) | screenshot (Chrome/Edge)
  --gl <mode>            default (default) | swiftshader | hardware
  --gif-fps <n>          GIF frame rate (default 25: exact 4 cs delays; 50 is the browser maximum)
  --report <file>        JSON report path (default: <out>.render.json)
  --root <dir>           Directory served to the browser (default: nearest ancestor with package.json or node_modules)
  --port <n>             Port for --serve (default 0: any free port)
  --timeout <seconds>    Per-operation timeout (default 60)
`;
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      out: { type: 'string' },
      codec: { type: 'string', default: 'h264' },
      chroma: { type: 'string', default: '420' },
      quality: { type: 'string', default: 'final' },
      frames: { type: 'string' },
      stills: { type: 'string' },
      analyze: { type: 'boolean', default: false },
      serve: { type: 'boolean', default: false },
      root: { type: 'string' },
      port: { type: 'string', default: '0' },
      transparent: { type: 'boolean', default: false },
      audio: { type: 'string' },
      crf: { type: 'string' },
      preset: { type: 'string' },
      blur: { type: 'string', default: '0' },
      'blur-mode': { type: 'string', default: 'adaptive' },
      shutter: { type: 'string', default: '180' },
      phase: { type: 'string' },
      blend: { type: 'string', default: 'linear' },
      scale: { type: 'string', default: '1' },
      workers: { type: 'string', default: '4' },
      browser: { type: 'string' },
      capture: { type: 'string', default: 'auto' },
      gl: { type: 'string', default: 'default' },
      'gif-fps': { type: 'string', default: '25' },
      report: { type: 'string' },
      timeout: { type: 'string', default: '60' },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  if (values.help || positionals.length !== 1) {
    process.stdout.write(USAGE);
    process.exit(values.help ? 0 : 2);
  }
  const draft = values.quality === 'draft';
  const requested = draft || Number(values.shutter) === 0 ? 1 : Math.max(1, Number(values.blur) || 1);
  const o = {
    ...values,
    input: path.resolve(positionals[0]),
    draft,
    samples: requested === 1 ? 1 : 2 ** Math.ceil(Math.log2(requested)),
    scale: draft ? 1 : Number(values.scale),
    shutter: Number(values.shutter),
    timeoutMs: Number(values.timeout) * 1000,
  };
  o.phase = values.phase === undefined ? -o.shutter / 2 : Number(values.phase);
  const checks = [
    [fs.existsSync(o.input), `composition not found: ${o.input}`],
    [['draft', 'final'].includes(o.quality), '--quality must be draft or final'],
    [Number.isInteger(o.scale) && o.scale >= 1 && o.scale <= 4, '--scale must be an integer from 1 to 4'],
    [o.samples <= 64, '--blur supports at most 64 samples'],
    [['adaptive', 'fixed'].includes(o['blur-mode']), '--blur-mode must be adaptive or fixed'],
    [['linear', 'srgb'].includes(o.blend), '--blend must be linear or srgb'],
    [o.shutter >= 0 && o.shutter <= 720, '--shutter must be in [0, 720]'],
    [['default', 'swiftshader', 'hardware'].includes(o.gl), '--gl must be default, swiftshader, or hardware'],
    [['h264', 'hevc', 'av1'].includes(o.codec), '--codec must be h264, hevc, or av1'],
    [['420', '444'].includes(o.chroma), '--chroma must be 420 or 444'],
    [['auto', 'beginframe', 'screenshot'].includes(o.capture), '--capture must be auto, beginframe, or screenshot'],
  ];
  for (const [ok, message] of checks) if (!ok) fail(message);
  return o;
}

function fail(message) {
  throw new Error(message);
}
const sha256 = (data) => crypto.createHash('sha256').update(data).digest('hex');
const elapsed = (start) => Number(((performance.now() - start) / 1000).toFixed(2));
const log = (message) => process.stderr.write(`${message}\n`);

// ---------- Local server (modules, fetch, fonts, and media need http, not file://) ----------

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.gif': 'image/gif',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf', '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.mp4': 'video/mp4', '.webm': 'video/webm',
  '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream', '.wasm': 'application/wasm',
  '.lottie': 'application/zip', '.riv': 'application/octet-stream', '.txt': 'text/plain; charset=utf-8',
};

function projectRoot(o) {
  if (o.root) return path.resolve(o.root);
  let dir = path.dirname(o.input);
  for (let i = 0; i < 5; i++) {
    if (fs.existsSync(path.join(dir, 'package.json')) || fs.existsSync(path.join(dir, 'node_modules'))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return path.dirname(o.input);
}

function serve(root, port) {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    let file = path.resolve(root, `.${decodeURIComponent(url.pathname)}`);
    if (file !== root && !file.startsWith(root + path.sep)) {
      res.writeHead(403).end();
      return;
    }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!fs.existsSync(file)) {
      res.writeHead(404).end();
      return;
    }
    const size = fs.statSync(file).size;
    const headers = { 'content-type': MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream', 'cache-control': 'no-store', 'accept-ranges': 'bytes' };
    const range = /bytes=(\d*)-(\d*)/.exec(req.headers.range ?? '');
    if (range) {
      const start = range[1] ? Number(range[1]) : size - Number(range[2]);
      const end = range[1] && range[2] ? Number(range[2]) : size - 1;
      res.writeHead(206, { ...headers, 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': end - start + 1 });
      fs.createReadStream(file, { start, end }).pipe(res);
      return;
    }
    res.writeHead(200, { ...headers, 'content-length': size });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(Number(port), '127.0.0.1', () => resolve(server));
  });
}

async function pageUrl(o) {
  const root = projectRoot(o);
  const relative = path.relative(root, o.input);
  if (relative.startsWith('..') || path.isAbsolute(relative)) fail(`composition ${o.input} is outside the served root ${root}; pass --root`);
  const server = await serve(root, o.serve ? o.port : 0);
  const url = `http://127.0.0.1:${server.address().port}/${relative.split(path.sep).map(encodeURIComponent).join('/')}`;
  return { server, url, root };
}

// ---------- Browser ----------

function newestDirs(root, pattern) {
  if (!root || !fs.existsSync(root)) return [];
  return fs.readdirSync(root).filter((d) => pattern.test(d)).sort((a, b) => b.localeCompare(a, undefined, { numeric: true })).map((d) => path.join(root, d));
}

function findBrowser(o) {
  if (o.browser) return o.browser;
  if (process.env.MOTION_BROWSER) return process.env.MOTION_BROWSER;
  const home = os.homedir();
  const shells = { win32: ['chrome-headless-shell-win64/chrome-headless-shell.exe'], darwin: ['chrome-headless-shell-mac-arm64/chrome-headless-shell', 'chrome-headless-shell-mac-x64/chrome-headless-shell'], linux: ['chrome-headless-shell-linux64/chrome-headless-shell'] }[process.platform] ?? [];
  const playwright = { win32: path.join(home, 'AppData/Local/ms-playwright'), darwin: path.join(home, 'Library/Caches/ms-playwright'), linux: path.join(home, '.cache/ms-playwright') }[process.platform];
  const candidates = [];
  if (o.capture !== 'screenshot') {
    for (const dir of newestDirs(playwright, /^chromium_headless_shell-\d+$/)) for (const s of shells) candidates.push(path.join(dir, s));
    for (const dir of newestDirs(path.join(home, '.cache/puppeteer/chrome-headless-shell'), /\d/)) for (const s of shells) candidates.push(path.join(dir, s));
  }
  candidates.push(
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  );
  const found = candidates.find((p) => fs.existsSync(p));
  if (!found) fail('no Chromium-family browser found; pass --browser or set MOTION_BROWSER');
  return found;
}

class CDP {
  constructor(write, timeoutMs) {
    this.write = write;
    this.timeoutMs = timeoutMs;
    this.id = 0;
    this.pending = new Map();
    this.listeners = new Map();
  }
  receive(text) {
    const msg = JSON.parse(text);
    if (msg.id) {
      const call = this.pending.get(msg.id);
      if (!call) return;
      this.pending.delete(msg.id);
      clearTimeout(call.timer);
      if (msg.error) call.reject(new Error(`${call.method}: ${msg.error.message}`));
      else call.resolve(msg.result);
      return;
    }
    for (const fn of this.listeners.get(`${msg.sessionId ?? ''}:${msg.method}`) ?? []) fn(msg.params);
  }
  send(method, params = {}, sessionId) {
    const id = ++this.id;
    this.write(JSON.stringify({ id, method, params, sessionId }));
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`${method}: no reply within ${this.timeoutMs / 1000}s`));
      }, this.timeoutMs);
      this.pending.set(id, { resolve, reject, method, timer });
    });
  }
  once(method, sessionId) {
    const key = `${sessionId ?? ''}:${method}`;
    return new Promise((resolve) => {
      const list = this.listeners.get(key) ?? [];
      const fn = (params) => {
        list.splice(list.indexOf(fn), 1);
        resolve(params);
      };
      list.push(fn);
      this.listeners.set(key, list);
    });
  }
}

const GL_FLAGS = {
  default: [],
  swiftshader: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  hardware: { win32: ['--use-angle=d3d11', '--enable-gpu-rasterization', '--ignore-gpu-blocklist'], darwin: ['--use-angle=metal', '--enable-gpu-rasterization'] }[process.platform] ?? ['--use-angle=gl-egl', '--enable-gpu-rasterization'],
};
const BEGIN_FRAME_FLAGS = [
  '--deterministic-mode', '--enable-begin-frame-control', '--disable-new-content-rendering-timeout',
  '--run-all-compositor-stages-before-draw', '--disable-threaded-animation', '--disable-threaded-scrolling',
  '--disable-checker-imaging', '--disable-image-animation-resync', '--enable-surface-synchronization',
];

// Windows can keep a profile locked for seconds after the browser exits; later runs remove what is left.
function sweepStaleProfiles() {
  const cutoff = Date.now() - 6 * 3600 * 1000;
  for (const name of fs.readdirSync(os.tmpdir())) {
    if (!name.startsWith('motion-render-')) continue;
    const dir = path.join(os.tmpdir(), name);
    try {
      if (fs.statSync(dir).mtimeMs < cutoff) fs.rmSync(dir, { recursive: true, force: true });
    } catch {}
  }
}

async function launchBrowser(o, browserPath, captureMode) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'motion-render-'));
  const args = [
    '--headless', '--remote-debugging-pipe', `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync',
    '--disable-breakpad', '--disable-crash-reporter', '--hide-scrollbars', '--mute-audio',
    '--force-color-profile=srgb', '--disable-lcd-text', '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-lazy-loading',
    '--allow-file-access-from-files', '--autoplay-policy=no-user-gesture-required', ...GL_FLAGS[o.gl],
    // beginFrame screenshots ignore the emulated scale factor; the window scale must be fixed at launch.
    ...(captureMode === 'beginframe' ? [...BEGIN_FRAME_FLAGS, `--force-device-scale-factor=${o.scale}`] : ['--run-all-compositor-stages-before-draw']),
    'about:blank',
  ];
  const proc = spawn(browserPath, args, { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] });
  let stderr = '';
  proc.stderr.on('data', (chunk) => { stderr = (stderr + chunk).slice(-4000); });
  const cdp = new CDP((text) => proc.stdio[3].write(`${text}\0`), o.timeoutMs);
  let buffered = '';
  proc.stdio[4].setEncoding('utf8');
  proc.stdio[4].on('data', (chunk) => {
    buffered += chunk;
    let end;
    while ((end = buffered.indexOf('\0')) !== -1) {
      const text = buffered.slice(0, end);
      buffered = buffered.slice(end + 1);
      cdp.receive(text);
    }
  });
  const exited = new Promise((resolve) => proc.on('exit', resolve));
  proc.on('exit', (code) => {
    for (const call of cdp.pending.values()) call.reject(new Error(`browser exited (${code}): ${stderr.slice(-800)}`));
  });
  const close = async () => {
    await Promise.race([cdp.send('Browser.close').catch(() => {}), new Promise((r) => setTimeout(r, 2000))]);
    proc.kill();
    await Promise.race([exited, new Promise((r) => setTimeout(r, 3000))]);
    try {
      fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    } catch {
      log(`note: could not remove temporary profile ${profile}`);
    }
  };
  const { product } = await cdp.send('Browser.getVersion');
  return { cdp, close, product };
}

const pageScript = (timeoutMs) => `
window.__MOTION_RENDER__ = true;
(() => {
  const counts = { random: 0, clock: 0 };
  let inSeek = false;
  window.__renderCounts = counts;
  window.__renderInSeek = (v) => { inSeek = v; };
  const wrap = (obj, key, bucket) => {
    const original = obj[key].bind(obj);
    obj[key] = (...args) => { if (inSeek) counts[bucket]++; return original(...args); };
  };
  wrap(Math, 'random', 'random');
  wrap(Date, 'now', 'clock');
  wrap(performance, 'now', 'clock');
})();
window.__renderRoot = () => document.querySelector('[data-composition-id]') ?? document.querySelector('[data-fps][data-duration]');
window.__renderInfo = async () => {
  const deadline = Date.now() + ${timeoutMs};
  const root = window.__renderRoot;
  while (!(root() && (window.__motion?.seek || Object.keys(window.__timelines ?? {}).length || root().hasAttribute('data-no-timeline')))) {
    if (Date.now() > deadline) throw new Error('composition never became seekable: need a root with data-composition-id plus window.__timelines or window.__motion.seek');
    await new Promise((r) => setTimeout(r, 25));
  }
  await document.fonts.ready;
  await Promise.all([...document.images].map((img) => img.decode().catch(() => { throw new Error('image failed to decode: ' + img.currentSrc); })));
  if (window.__motion?.ready) await window.__motion.ready;
  const d = root().dataset;
  const warnings = [];
  if (window.gsap?.globalTimeline) {
    const registered = new Set(Object.values(window.__timelines ?? {}));
    const loose = window.gsap.globalTimeline.getChildren(false, true, true).filter((c) => !registered.has(c) && !c.paused());
    if (loose.length) warnings.push(loose.length + ' running GSAP animation(s) sit outside window.__timelines and will not seek; add them to a registered paused timeline');
  }
  if (document.querySelector('video')) warnings.push('<video> elements do not seek frame-accurately; pre-extract frames and swap images in a seek hook');
  if (document.getAnimations().some((a) => a.constructor.name === 'CSSTransition')) warnings.push('CSS transitions are state-triggered and not part of the composition clock');
  return { id: d.compositionId ?? 'main', width: Number(d.width), height: Number(d.height), fps: String(d.fps ?? ''), duration: Number(d.duration), warnings };
};
window.__renderSeek = async (t) => {
  window.__renderInSeek(true);
  try {
    for (const tl of Object.values(window.__timelines ?? {})) { tl.pause(); tl.seek(t, true); }
    if (window.__motion?.seek) await window.__motion.seek(t);
    for (const a of document.getAnimations()) { a.pause(); a.currentTime = t * 1000; }
  } finally {
    window.__renderInSeek(false);
  }
  const pending = [...document.images].filter((img) => !img.complete);
  if (pending.length) await Promise.all(pending.map((img) => img.decode().catch(() => {})));
  await document.fonts.ready;
  // beginFrame returns pixels only on damage; a 1 px layer at 1/10000 opacity forces it without changing 8-bit output.
  const d = window.__renderDamage ??= document.documentElement.appendChild(document.createElement('div'));
  d.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;background:#000;pointer-events:none;z-index:2147483647;will-change:opacity;opacity:' + (d.style.opacity === '0.0001' ? '0.0002' : '0.0001');
};
window.__renderSeekProbe = async (t, phase) => {
  await window.__renderSeek(t);
  const els = window.__renderProbeEls ??= [...(window.__renderRoot() ?? document.body).querySelectorAll('*')].slice(0, 800);
  const rects = els.map((el) => el.getBoundingClientRect());
  if (phase === 'open') { window.__renderOpenRects = rects; return 0; }
  let max = 0;
  rects.forEach((r, i) => {
    const a = window.__renderOpenRects[i];
    if (r.width <= 0 || r.height <= 0) return;
    max = Math.max(max, Math.abs(r.left - a.left), Math.abs(r.top - a.top), Math.abs(r.right - a.right), Math.abs(r.bottom - a.bottom));
  });
  return max;
};
window.__renderMetrics = () => {
  const root = window.__renderRoot() ?? document.body;
  const origin = root.getBoundingClientRect();
  const els = window.__renderTracked ??= [...root.querySelectorAll('*')].filter((el) => !(el instanceof SVGElement && !(el instanceof SVGGraphicsElement)) && !['SCRIPT', 'STYLE', 'BR'].includes(el.tagName)).slice(0, 600);
  const cut = (a, b) => ({ left: Math.max(a.left, b.left), top: Math.max(a.top, b.top), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) });
  const area = (r) => Math.max(0, r.right - r.left) * Math.max(0, r.bottom - r.top);
  const out = [];
  for (const el of els) {
    const r = el.getBoundingClientRect();
    let opacity = Number(getComputedStyle(el).opacity);
    let clip = origin;
    for (let n = el.parentElement; n && n !== document.documentElement; n = n.parentElement) {
      const cs = getComputedStyle(n);
      opacity *= Number(cs.opacity);
      if (cs.overflow !== 'visible' || cs.clipPath !== 'none') clip = cut(clip, n.getBoundingClientRect());
    }
    const visible = area(r) > 0 ? area(cut(r, clip)) / area(r) : 0;
    out.push(+(r.x + r.width / 2 - origin.x).toFixed(3), +(r.y + r.height / 2 - origin.y).toFixed(3), +r.width.toFixed(3), +r.height.toFixed(3), +opacity.toFixed(4), +visible.toFixed(4));
  }
  return out;
};
window.__renderLabels = () => (window.__renderTracked ?? []).map((el) => {
  const id = el.id ? '#' + el.id : '';
  const cls = typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\\s+/).slice(0, 2).join('.') : '';
  const text = (el.childElementCount === 0 ? el.textContent ?? '' : '').trim().slice(0, 24);
  return { label: el.tagName.toLowerCase() + id + cls + (text ? ' "' + text + '"' : ''), text: Boolean(text), leaf: el.childElementCount === 0 };
});
`;

async function openPage(o, browser, url, metrics, captureMode) {
  const { cdp } = browser;
  const { targetId } = await cdp.send('Target.createTarget', captureMode === 'beginframe' ? { url: 'about:blank', enableBeginFrameControl: true } : { url: 'about:blank', newWindow: true });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const page = { o, cdp, sessionId, captureMode, tick: 0, interval: 1000 / 60 };
  await cdp.send('Page.enable', {}, sessionId);
  await cdp.send('Runtime.enable', {}, sessionId);
  await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: pageScript(o.timeoutMs) }, sessionId);
  await setMetrics(page, metrics);
  const loaded = cdp.once('Page.loadEventFired', sessionId);
  await pumpWhile(page, cdp.send('Page.navigate', { url }, sessionId));
  await pumpWhile(page, loaded);
  return page;
}

async function setMetrics(page, { width, height, deviceScaleFactor }) {
  await page.cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor, mobile: false }, page.sessionId);
  if (page.o.transparent) await page.cdp.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } }, page.sessionId);
}

function beginFrame(page, screenshot) {
  page.tick += page.interval;
  return page.cdp.send('HeadlessExperimental.beginFrame', { frameTimeTicks: page.tick, interval: page.interval, ...(screenshot ? { screenshot } : {}) }, page.sessionId);
}

// Under beginFrame control nothing renders (and rAF never fires) unless frames are issued, so loading needs a pump.
async function pumpWhile(page, promise) {
  if (page.captureMode !== 'beginframe') return promise;
  let settled = false;
  const result = promise.finally(() => { settled = true; });
  await Promise.race([result.catch(() => {}), new Promise((r) => setTimeout(r, 20))]);
  while (!settled) {
    await beginFrame(page);
    await new Promise((r) => setTimeout(r, 4));
  }
  return result;
}

async function evaluate(page, expression, { pump = false } = {}) {
  const pending = page.cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, page.sessionId);
  const { result, exceptionDetails } = await (pump ? pumpWhile(page, pending) : pending);
  if (exceptionDetails) fail(exceptionDetails.exception?.description ?? exceptionDetails.text);
  return result.value;
}

async function capture(page) {
  const format = { format: 'png', optimizeForSpeed: !page.o.transparent };
  if (page.captureMode === 'screenshot') {
    const { data } = await page.cdp.send('Page.captureScreenshot', { ...format, captureBeyondViewport: false }, page.sessionId);
    return Buffer.from(data, 'base64');
  }
  const { screenshotData } = await beginFrame(page, format);
  if (!screenshotData) fail('beginFrame returned no pixels after a forced damage; retry with --capture screenshot');
  return Buffer.from(screenshotData, 'base64');
}

// ---------- Sampling ----------

function sampleTimes(o, frame, meta) {
  const frameTime = (frame * meta.fps.den) / meta.fps.num;
  if (o.samples === 1) return [frameTime];
  const exposure = o.shutter / 360 / meta.fps.value;
  const start = frameTime + o.phase / 360 / meta.fps.value;
  return Array.from({ length: o.samples }, (_, k) => Math.min(Math.max(start + ((k + 0.5) / o.samples) * exposure, 0), meta.duration));
}

async function captureFrame(page, frame, meta) {
  const { o } = page;
  const times = sampleTimes(o, frame, meta);
  if (times.length === 1) {
    await evaluate(page, `window.__renderSeek(${times[0]})`);
    return [await capture(page)];
  }
  const [open, close] = [times[0], times.at(-1)];
  await evaluate(page, `window.__renderSeekProbe(${open}, 'open')`);
  const first = await capture(page);
  const travel = await evaluate(page, `window.__renderSeekProbe(${close}, 'close')`);
  const last = await capture(page);
  if (last.equals(first)) return [first];
  let n = o.samples;
  if (o['blur-mode'] === 'adaptive') {
    // DOM edges measure travel in output px; canvas, rotation, or color changes report 0 and get a middle count.
    const needed = travel > 0 ? Math.ceil(travel / 1.5) + 1 : 8;
    n = Math.min(o.samples, Math.max(2, 2 ** Math.ceil(Math.log2(needed))));
  }
  const middle = [];
  for (let i = 1; i < n - 1; i++) {
    await evaluate(page, `window.__renderSeek(${open + ((close - open) * i) / (n - 1)})`);
    middle.push(await capture(page));
  }
  return [first, ...middle, last];
}

class Pool {
  constructor(size) {
    this.workers = Array.from({ length: size }, () => new Worker(fileURLToPath(import.meta.url)));
    this.idle = [...this.workers];
    this.queue = [];
    this.calls = new Map();
    this.id = 0;
    for (const worker of this.workers) {
      worker.on('message', ({ id, error }) => {
        const call = this.calls.get(id);
        this.calls.delete(id);
        if (error) call.reject(new Error(error));
        else call.resolve();
        this.idle.push(worker);
        this.drain();
      });
      worker.on('error', (error) => { for (const call of this.calls.values()) call.reject(error); });
    }
  }
  run(job) {
    return new Promise((resolve, reject) => {
      this.queue.push({ job, resolve, reject });
      this.drain();
    });
  }
  drain() {
    while (this.idle.length && this.queue.length) {
      const worker = this.idle.pop();
      const { job, resolve, reject } = this.queue.shift();
      const id = ++this.id;
      this.calls.set(id, { resolve, reject });
      worker.postMessage({ id, job });
    }
  }
  close() {
    return Promise.all(this.workers.map((w) => w.terminate()));
  }
}

const frameHash = (pngs) => sha256(Buffer.concat(pngs.map((p) => Buffer.from(sha256(p), 'hex'))));

// Each page renders one contiguous range, so its raster caches evolve as they would in linear playback.
async function renderChunks(pages, frames, meta, { dir, processing, pool }) {
  const per = Math.ceil(frames.length / pages.length);
  const hashes = new Array(frames.length);
  const step = Math.max(1, Math.round(meta.fps.value));
  let done = 0;
  let samples = 0;
  let failed = null;
  await Promise.all(pages.map(async (page, w) => {
    const slice = frames.slice(w * per, (w + 1) * per);
    const inflight = new Set();
    try {
      for (let j = 0; j < slice.length && !failed; j++) {
        const pngs = await captureFrame(page, slice[j], meta);
        hashes[w * per + j] = frameHash(pngs);
        samples += pngs.length;
        const out = path.join(dir, `frame-${String(slice[j]).padStart(5, '0')}.png`);
        if (!processing) fs.writeFileSync(out, pngs[0]);
        else {
          const job = pool.run({ ...processing, pngs, out }).catch((error) => { failed ??= error; });
          inflight.add(job);
          job.finally(() => inflight.delete(job));
          if (inflight.size >= 3) await Promise.race(inflight);
        }
        if (++done % step === 0 || done === frames.length) log(`  ${done}/${frames.length} frames`);
      }
      await Promise.all(inflight);
    } catch (error) {
      failed ??= error;
    }
  }));
  if (failed) throw failed;
  return { hashes, samples };
}

// ---------- Output ----------

function outputSpec(o, out, meta) {
  const ext = path.extname(out).toLowerCase();
  const gop = String(Math.max(1, Math.round(meta.fps.value / 2)));
  const tags = 'setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv';
  const matrix = (range) => `scale=out_color_matrix=bt709${range ? ':out_range=tv' : ''}:flags=lanczos+accurate_rnd+full_chroma_int`;
  if (ext === '.mp4') {
    if (o.transparent) fail('.mp4 has no alpha; use .mov or .webm with --transparent');
    if (o.codec === 'hevc') {
      return { kind: 'video', codec: 'hevc_10bit', filters: [matrix(true), 'format=yuv420p10le', tags], args: ['-c:v', 'libx265', '-preset', o.preset ?? (o.draft ? 'fast' : 'slow'), '-crf', o.crf ?? (o.draft ? '24' : '17'), '-tag:v', 'hvc1', '-x265-params', `keyint=${gop}:min-keyint=${gop}:open-gop=0:aq-mode=3:log-level=error`, '-movflags', '+faststart'], audio: ['-c:a', 'aac', '-b:a', '320k', '-ar', '48000'] };
    }
    if (o.codec === 'av1') {
      return { kind: 'video', codec: 'av1_10bit', filters: [matrix(true), 'format=yuv420p10le', tags], args: ['-c:v', 'libsvtav1', '-preset', o.preset ?? (o.draft ? '8' : '4'), '-crf', o.crf ?? (o.draft ? '35' : '24'), '-g', gop, '-svtav1-params', 'tune=0', '-movflags', '+faststart'], audio: ['-c:a', 'libopus', '-b:a', '192k', '-ar', '48000'] };
    }
    const chroma444 = o.chroma === '444';
    return {
      kind: 'video', codec: chroma444 ? 'h264_444' : 'h264',
      filters: [matrix(true), chroma444 ? 'format=yuv444p' : 'format=yuv420p', tags],
      args: ['-c:v', 'libx264', '-preset', o.preset ?? (o.draft ? 'veryfast' : 'slow'), '-crf', o.crf ?? (o.draft ? '23' : '16'), '-tune', 'animation', '-bf', '2', '-profile:v', chroma444 ? 'high444' : 'high', '-g', gop, '-keyint_min', gop, '-sc_threshold', '0', '-x264-params', 'aq-mode=3', '-movflags', '+faststart'],
      audio: ['-c:a', 'aac', '-b:a', '320k', '-ar', '48000'],
    };
  }
  if (ext === '.mov') {
    return o.transparent
      ? { kind: 'video', codec: 'prores_4444', filters: [matrix(false), 'format=yuva444p10le', tags], args: ['-c:v', 'prores_ks', '-profile:v', '4444', '-alpha_bits', '16', '-vendor', 'apl0'], audio: ['-c:a', 'pcm_s24le', '-ar', '48000'] }
      : { kind: 'video', codec: 'prores_422hq', filters: [matrix(true), 'format=yuv422p10le', tags], args: ['-c:v', 'prores_ks', '-profile:v', '3', '-vendor', 'apl0'], audio: ['-c:a', 'pcm_s24le', '-ar', '48000'] };
  }
  if (ext === '.webm') {
    return {
      kind: 'video', codec: o.transparent ? 'vp9_alpha' : 'vp9',
      filters: [matrix(true), o.transparent ? 'format=yuva420p' : 'format=yuv420p', tags],
      args: ['-c:v', 'libvpx-vp9', '-crf', o.crf ?? (o.draft ? '34' : '20'), '-b:v', '0', '-row-mt', '1', '-deadline', 'good', '-cpu-used', o.draft ? '5' : '2', '-g', gop, ...(o.transparent ? ['-auto-alt-ref', '0'] : [])],
      audio: ['-c:a', 'libopus', '-b:a', '192k', '-ar', '48000'],
    };
  }
  if (ext === '.gif') {
    const gifFps = Number(o['gif-fps']);
    return { kind: 'gif', codec: 'gif', gifFps, filters: [`fps=${gifFps}`, 'split[g0][g1];[g0]palettegen=stats_mode=diff[p];[g1][p]paletteuse=dither=sierra2_4a:diff_mode=rectangle'], args: ['-loop', '0'] };
  }
  if (ext === '') return { kind: 'png', codec: 'png' };
  fail(`unsupported output extension "${ext}"; use .mp4, .mov, .webm, .gif, or a directory`);
  return null;
}

function spawnFfmpeg(args) {
  const ff = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });
  let stderr = '';
  ff.stderr.on('data', (chunk) => { stderr = (stderr + chunk).slice(-6000); });
  return new Promise((resolve, reject) => {
    ff.on('error', (e) => reject(new Error(`ffmpeg failed to start: ${e.message}`)));
    ff.on('exit', (code) => (code ? reject(new Error(`ffmpeg exited ${code}: ${stderr}`)) : resolve()));
  });
}

function holdsFrom(hashes, frames, meta) {
  const holds = [];
  let start = 0;
  for (let i = 1; i <= hashes.length; i++) {
    if (i < hashes.length && hashes[i] === hashes[start]) continue;
    if (i - start >= 2) holds.push({ from: frames[start], to: frames[i - 1], seconds: Number(((i - start) / meta.fps.value).toFixed(3)) });
    start = i;
  }
  return holds;
}

function pixelDiff(a, b) {
  if (a.equals(b)) return { identical: true, maxDelta: 0, blockDelta: 0 };
  const pa = decodePng(a);
  const pb = decodePng(b);
  if (pa.px.length !== pb.px.length) return { identical: false, maxDelta: 255, blockDelta: 255 };
  let max = 0;
  for (let i = 0; i < pa.px.length; i++) max = Math.max(max, Math.abs(pa.px[i] - pb.px[i]));
  // Raster-cache resampling moves edge pixels; real state errors survive an 8x8 block average.
  const blocks = (img) => {
    const bw = Math.ceil(img.width / 8);
    const sums = new Float64Array(bw * Math.ceil(img.height / 8) * 3);
    for (let y = 0; y < img.height; y++) {
      for (let x = 0; x < img.width; x++) {
        const i = (y * img.width + x) * img.channels;
        const b = (((y >> 3) * bw) + (x >> 3)) * 3;
        for (let c = 0; c < 3; c++) sums[b + c] += img.px[i + c] / 64;
      }
    }
    return sums;
  };
  const ba = blocks(pa);
  const bb = blocks(pb);
  let blockDelta = 0;
  for (let i = 0; i < ba.length; i++) blockDelta = Math.max(blockDelta, Math.abs(ba[i] - bb[i]));
  return { identical: false, maxDelta: max, blockDelta: Number(blockDelta.toFixed(2)) };
}

function analyzeMotion(series, labels, meta) {
  const findings = [];
  const elements = [];
  const fps = meta.fps.value;
  for (let e = 0; e < labels.length; e++) {
    const at = (f, k) => series[f][e * 6 + k];
    // Visible = opacity × unclipped share of the box. Entrances from masks and exits off-stage are not jank.
    const shown = (f) => at(f, 4) * at(f, 5) > 0.25 && at(f, 2) > 0 && at(f, 3) > 0;
    const speed = (f) => Math.hypot(at(f, 0) - at(f - 1, 0), at(f, 1) - at(f - 1, 1));
    let maxSpeed = 0;
    let moving = 0;
    for (let f = 1; f < series.length; f++) {
      if (!shown(f) || !shown(f - 1)) continue;
      const s = speed(f);
      if (s > 0.01) moving++;
      maxSpeed = Math.max(maxSpeed, s);
    }
    if (!moving) continue;
    // Animation on twos or threes jumps on a fixed cadence (a smooth camera may add drift between jumps);
    // per-frame smoothness rules do not apply to it.
    const moves = [];
    // Comparing three successive speeds needs frames f-2 through f+1.
    for (let f = 2; f < series.length - 1; f++) {
      if (!shown(f) || !shown(f - 1) || !shown(f + 1)) continue;
      const s = speed(f);
      if (s > 0.5 && s > 2 * Math.min(speed(f - 1), speed(f + 1)) + 0.05) moves.push(f);
    }
    const gaps = moves.slice(1).map((f, i) => f - moves[i]).filter((g) => g < fps / 2);
    const tally = new Map();
    for (const g of gaps) tally.set(g, (tally.get(g) ?? 0) + 1);
    const [cadence, hits] = [...tally].sort((a, b) => b[1] - a[1])[0] ?? [1, 0];
    const steppedEvery = gaps.length >= 1 && cadence >= 2 && cadence <= 8 && hits >= 0.6 * gaps.length ? cadence : 0;
    elements.push({ element: labels[e].label, maxSpeedPxPerFrame: Number(maxSpeed.toFixed(2)), maxSpeedPxPerSecond: Math.round(maxSpeed * fps), movingSeconds: Number((moving / fps).toFixed(2)), ...(steppedEvery && { steppedEvery }) });
    if (steppedEvery) continue;
    const note = { 'hard-stop': 'a visible element stops dead from speed; ease into the stop unless it is a deliberate impact', 'jolt-start': 'a visible element at rest starts at full speed; use an in-out ease or anticipation for on-screen moves', 'velocity-step': 'speed jumps mid-motion: chained tweens with mismatched velocity, or per-keyframe eases', 'untracked-speed': 'moves more than 1/8 of the frame width per frame; the eye cannot track it, so render with --blur or it will strobe' };
    let flaggedFast = false;
    for (let f = 2; f < series.length; f++) {
      if (!shown(f) || !shown(f - 1) || !shown(f - 2)) continue;
      const [a, b] = [speed(f - 1), speed(f)];
      let kind = null;
      if (Math.max(a, b) > meta.width / 8) {
        if (!flaggedFast) findings.push({ kind: 'untracked-speed', element: labels[e].label, frame: f, pxPerFrame: Number(Math.max(a, b).toFixed(1)), note: note['untracked-speed'] });
        flaggedFast = true;
        continue;
      }
      if (a > 3 && b < 0.05) kind = 'hard-stop';
      else if (a < 0.05 && b > 3 && f >= 4 && shown(f - 3) && speed(f - 2) < 0.05) kind = 'jolt-start';
      else if (Math.min(a, b) > 0.05 && Math.abs(b - a) > Math.max(2, 0.5 * Math.max(a, b))) kind = 'velocity-step';
      if (kind) findings.push({ kind, element: labels[e].label, frame: f, from: Number(a.toFixed(2)), to: Number(b.toFixed(2)), note: note[kind] });
    }
    let run = 0;
    for (let f = 1; f <= series.length; f++) {
      const s = f < series.length && shown(f) && shown(f - 1) ? speed(f) : 0;
      if (s > 0.004 && s < 0.2) run++;
      else {
        if (run >= Math.round(fps * 0.5) && labels[e].text) findings.push({ kind: 'subpixel-creep', element: labels[e].label, frame: f - run, frames: run, note: 'text drifts under 0.2 px/frame through a long ease tail; shorten the tail or settle sooner' });
        run = 0;
      }
    }
    if (labels[e].text && maxSpeed * fps > 2600) findings.push({ kind: 'fast-text', element: labels[e].label, pxPerSecond: Math.round(maxSpeed * fps), note: 'visible text moves faster than the eye can read; acceptable only inside a blurred entrance or exit' });
  }
  const seen = new Set();
  const unique = findings.filter((item) => {
    const key = `${item.kind}|${item.element}|${Math.round((item.frame ?? 0) / 6)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return { elements: elements.sort((a, b) => b.maxSpeedPxPerSecond - a.maxSpeedPxPerSecond).slice(0, 40), findings: unique.slice(0, 200), findingCount: unique.length };
}

// Pace profiles ordered by intended energy (pace.js); sections two ranks apart should measure in that order.
const ENERGY_RANK = { dreamy: 1, subtle: 1, elegant: 2, organic: 2, smooth: 3, mechanical: 3, stepped: 3, cinematic: 3, playful: 4, snappy: 4, dynamic: 5, glitch: 5, heavy: 5, aggressive: 6 };

// Energy = visible change per second: leaf travel and resize as a share of the frame diagonal, plus
// appearing and disappearing area, weighted by √(area share). Relative, for contrast between passages;
// reported on a square-root scale (0-100) so quiet passages stay visible next to a hit.
function analyzeEnergy(series, labels, meta, intent) {
  const fps = meta.fps.value;
  const diag = Math.hypot(meta.width, meta.height);
  const stage = meta.width * meta.height;
  const frames = series.length;
  const energy = new Float64Array(frames);
  for (let e = 0; e < labels.length; e++) {
    if (!labels[e].leaf) continue;
    const at = (f, k) => series[f][e * 6 + k];
    const seen = (f) => at(f, 4) * at(f, 5);
    for (let f = 1; f < frames; f++) {
      const [v0, v1] = [seen(f - 1), seen(f)];
      if (!v0 && !v1) continue;
      const share = Math.min(1, Math.max(at(f, 2) * at(f, 3), at(f - 1, 2) * at(f - 1, 3)) / stage);
      const geom = Math.abs(at(f, 0) - at(f - 1, 0)) + Math.abs(at(f, 1) - at(f - 1, 1)) + Math.abs(at(f, 2) - at(f - 1, 2)) + Math.abs(at(f, 3) - at(f - 1, 3));
      energy[f] += Math.sqrt(share) * ((geom / diag) * Math.max(v0, v1) + 0.2 * Math.abs(v1 - v0)) * fps;
    }
  }
  const mean = (a, b) => {
    let s = 0;
    for (let f = Math.max(1, a); f < b; f++) s += energy[f];
    return b > Math.max(1, a) ? s / (b - Math.max(1, a)) : 0;
  };
  const seconds = Array.from({ length: Math.ceil(frames / fps) }, (_, i) => mean(Math.round(i * fps), Math.min(frames, Math.round((i + 1) * fps))));
  const top = Math.max(...seconds, 1e-9);
  const norm = (x) => Math.round(100 * Math.sqrt(x / top));
  const bars = '▁▂▃▄▅▆▇█';
  const findings = [];
  const curve = seconds.map(norm);
  const avg = seconds.reduce((s, x) => s + x, 0) / seconds.length;
  const spread = Math.sqrt(seconds.reduce((s, x) => s + (x - avg) ** 2, 0) / seconds.length) / (avg || 1);
  if (frames / fps >= 6 && spread < 0.35) findings.push({ kind: 'flat-energy', spread: Number(spread.toFixed(2)), note: 'energy barely changes from second to second; give passages contrasting levels (calm, build, hit, breathe)' });
  const sorted = [...energy].sort((a, b) => a - b);
  const quiet = 0.05 * sorted[Math.floor(0.9 * (frames - 1))];
  const sections = (intent?.plan ?? []).slice().sort((a, b) => a.at - b.at).map((s, i, all) => {
    const [a, b] = [Math.round(s.at * fps), Math.min(frames, Math.round((all[i + 1]?.at ?? frames / fps) * fps))];
    let still = 0;
    for (let f = Math.max(1, a); f < b; f++) if (energy[f] <= quiet) still++;
    return { name: s.name, profile: s.profile, from: a, to: b, mean: norm(mean(a, b)), still: Number((still / Math.max(1, b - a)).toFixed(2)) };
  });
  for (const a of sections) for (const b of sections) {
    const [ra, rb] = [ENERGY_RANK[a.profile], ENERGY_RANK[b.profile]];
    if (ra && rb && ra >= rb + 2 && a.mean <= b.mean) findings.push({ kind: 'energy-mismatch', section: a.name, than: b.name, note: `"${a.name}" (${a.profile}) measures no more energy than "${b.name}" (${b.profile}); raise the first or calm the second` });
  }
  for (const h of intent?.hits ?? []) {
    const hf = Math.floor(h.t * fps + 1e-9);
    const peak = Math.max(...energy.slice(Math.max(1, hf - 1), Math.min(frames, hf + 4)));
    const before = mean(hf - Math.round(0.5 * fps), hf - Math.round(0.1 * fps));
    if (h.amount >= 0.3 && peak < 3 * before) findings.push({ kind: 'soft-hit', frame: hf, ratio: Number((peak / (before || 1e-9)).toFixed(1)), note: 'the hit does not stand out from the half second before it; calm the approach or stack more channels on the contact frame' });
  }
  return { perSecond: curve, sparkline: curve.map((x) => bars[Math.min(7, Math.floor(x / 12.5))]).join(''), sections, findings };
}

function parseFps(value) {
  const match = String(value).trim().match(/^(\d+(?:\.\d+)?)(?:\/(\d+))?$/);
  if (!match) fail(`data-fps must look like 60, 24, or 60000/1001 (got "${value}")`);
  let num = Number(match[1]);
  let den = Number(match[2] ?? 1);
  if (!Number.isInteger(num)) {
    const known = { 23.976: [24000, 1001], 29.97: [30000, 1001], 47.952: [48000, 1001], 59.94: [60000, 1001], 119.88: [120000, 1001] };
    if (!known[num]) fail(`non-integer fps ${num}: write it as a rational such as 60000/1001`);
    [num, den] = known[num];
  }
  return { num, den, value: num / den };
}

// ---------- Main ----------

async function main() {
  const o = cli();
  if (o.serve) {
    const { url, root } = await pageUrl(o);
    log(`serving ${root}\npreview: ${url}\nkeys: space play/pause, arrows step frames (shift x10), [ ] speed, ?t=2.5 or ?frame=150, ?clean hides the HUD`);
    return;
  }
  const started = performance.now();
  sweepStaleProfiles();
  const browserPath = findBrowser(o);
  const shell = /headless[-_]shell/i.test(browserPath);
  const captureMode = o.capture === 'auto' ? (shell ? 'beginframe' : 'screenshot') : o.capture;
  if (captureMode === 'screenshot' && shell) fail('chrome-headless-shell needs --capture beginframe; use Chrome or Edge for screenshot mode');
  const browsers = [];
  let pool = null;
  const { server, url } = await pageUrl(o);
  const cleanup = async () => {
    await Promise.all(browsers.map((b) => b.close()));
    await pool?.close();
    server.close();
    server.closeAllConnections?.();
  };
  process.once('SIGINT', () => cleanup().finally(() => process.exit(130)));
  const report = { tool: 'motion-design render.mjs', composition: { path: o.input, sha256: sha256(fs.readFileSync(o.input)) }, warnings: [] };
  try {
    browsers.push(await launchBrowser(o, browserPath, captureMode));
    const probe = await openPage(o, browsers[0], url, { width: 1920, height: 1080, deviceScaleFactor: o.scale }, captureMode);
    const info = await evaluate(probe, 'window.__renderInfo()', { pump: true });
    if (!(info.width > 0 && info.height > 0)) fail('composition root needs data-width and data-height in px');
    if (!(info.duration > 0)) fail('composition root needs data-duration in seconds');
    const fps = parseFps(info.fps || '60');
    const totalFrames = Math.round((info.duration * fps.num) / fps.den);
    if (Math.abs(totalFrames - (info.duration * fps.num) / fps.den) > 1e-6) fail(`data-duration ${info.duration}s is not a whole number of frames at ${fps.num}/${fps.den}`);
    const meta = { ...info, fps, frames: totalFrames };
    report.composition = { ...report.composition, id: info.id, width: info.width, height: info.height, fps: `${fps.num}/${fps.den}`, duration: info.duration, frames: totalFrames };
    report.warnings.push(...info.warnings);
    report.browser = { path: browserPath, product: browsers[0].product, capture: captureMode };
    log(`${path.basename(o.input)}: ${info.width}x${info.height} @ ${fps.num}/${fps.den} fps, ${totalFrames} frames | ${captureMode} via ${browsers[0].product}`);

    let frames;
    if (o.stills) frames = o.stills.split(',').map((s) => Number(s.trim()));
    else if (o.frames) {
      const [a, b] = o.frames.split(':').map(Number);
      frames = Array.from({ length: b - a }, (_, i) => a + i);
    } else frames = Array.from({ length: totalFrames }, (_, i) => i);
    if (!frames.length || frames.some((f) => !Number.isInteger(f) || f < 0 || f >= totalFrames)) fail(`frames must be integers in [0, ${totalFrames})`);

    const metrics = { width: info.width, height: info.height, deviceScaleFactor: o.scale };
    await setMetrics(probe, metrics);
    probe.interval = 1000 / fps.value;

    if (o.analyze) {
      const series = [];
      for (const f of frames) {
        await evaluate(probe, `window.__renderSeek(${(f * fps.den) / fps.num})`);
        series.push(await evaluate(probe, 'window.__renderMetrics()'));
      }
      const labels = await evaluate(probe, 'window.__renderLabels()');
      const motion = analyzeMotion(series, labels, meta);
      // Plan and hit times are absolute; they apply only when the series starts at frame 0.
      const intent = frames[0] === 0 ? await evaluate(probe, '({ plan: window.__motion?.plan ?? [], hits: window.__motion?.hits ?? [] })') : { plan: [], hits: [] };
      const energy = analyzeEnergy(series, labels, meta, intent);
      // Shake and punch from declared impacts are deliberate discontinuities, not jank.
      const shaken = (frame) => intent.hits.some((h) => frame >= Math.floor(h.t * fps.value) - 2 && frame <= Math.floor(h.t * fps.value) + Math.round(fps.value / 2));
      const kept = motion.findings.filter((x) => !(['hard-stop', 'jolt-start', 'velocity-step'].includes(x.kind) && shaken(x.frame)));
      if (kept.length < motion.findings.length) motion.intendedByImpacts = motion.findings.length - kept.length;
      motion.findingCount -= motion.findings.length - kept.length;
      motion.findings = kept;
      motion.energy = energy;
      motion.findings.push(...energy.findings);
      motion.findingCount += energy.findings.length;
      delete energy.findings;
      const counts = await evaluate(probe, 'window.__renderCounts');
      if (counts.random) motion.findings.unshift({ kind: 'nondeterminism', note: `Math.random ran ${counts.random} times during seeks; derive randomness from a seeded hash of (seed, index)` });
      if (counts.clock > Math.max(8, frames.length / 4)) motion.findings.unshift({ kind: 'nondeterminism', note: `Date.now/performance.now ran ${counts.clock} times during ${frames.length} seeks; derive state from the seek time` });
      const canvasShare = await evaluate(probe, `(() => {
        const r = document.querySelector('[data-composition-id]').getBoundingClientRect();
        let a = 0;
        for (const c of document.querySelectorAll('canvas')) {
          const b = c.getBoundingClientRect();
          a = Math.max(a, Math.max(0, Math.min(b.right, r.right) - Math.max(b.left, r.left)) * Math.max(0, Math.min(b.bottom, r.bottom) - Math.max(b.top, r.top)));
        }
        return a / (r.width * r.height);
      })()`);
      if (canvasShare > 0.25) motion.findings.unshift({ kind: 'canvas-blind', note: `a canvas covers ${Math.round(canvasShare * 100)}% of the stage; motion drawn inside it is not measured, so judge it from stills and a draft` });
      const out = path.resolve(o.report ?? o.out ?? path.join(path.dirname(o.input), 'renders', `${path.parse(o.input).name}.motion.json`));
      fs.mkdirSync(path.dirname(out), { recursive: true });
      Object.assign(report, { mode: 'analyze', motion, seconds: elapsed(started) });
      fs.writeFileSync(out, JSON.stringify(report, null, 2));
      log(`analyze: ${motion.elements.length} moving elements, ${motion.findingCount} findings -> ${out}`);
      log(`energy per second: ${energy.sparkline}${energy.sections.length ? '  ' + energy.sections.map((s) => `${s.name}(${s.profile}) ${s.mean}`).join(' · ') : ''}`);
      return;
    }

    const out = path.resolve(o.out ?? path.join(path.dirname(o.input), 'renders', `${path.parse(o.input).name}.mp4`));
    const stills = Boolean(o.stills);
    if (stills && path.extname(out)) fail('--stills writes PNG files; --out must be a directory');
    const spec = stills ? { kind: 'png', codec: 'png' } : outputSpec(o, out, meta);
    fs.mkdirSync(spec.kind === 'png' ? out : path.dirname(out), { recursive: true });

    const workerCount = Math.max(1, Math.min(Number(o.workers), frames.length));
    // beginFrame-controlled targets crash a shared GPU process on Windows: one browser per worker.
    const extra = await Promise.all(Array.from({ length: workerCount - 1 }, async () => {
      let host = browsers[0];
      if (captureMode === 'beginframe') {
        host = await launchBrowser(o, browserPath, captureMode);
        browsers.push(host);
      }
      const page = await openPage(o, host, url, metrics, captureMode);
      page.interval = 1000 / fps.value;
      await evaluate(page, 'window.__renderInfo()', { pump: true });
      return page;
    }));
    const pages = [probe, ...extra];

    const determinism = { checked: false };
    if (!o.draft && frames.length >= 3) {
      const probeFrames = [frames[Math.floor(frames.length / 2)], frames[0], frames.at(-1), frames[Math.floor(frames.length / 2)]];
      const shots = [];
      for (const f of probeFrames) {
        await evaluate(probe, `window.__renderSeek(${(f * fps.den) / fps.num})`);
        shots.push(await capture(probe));
      }
      let diff = pixelDiff(shots[0], shots[3]);
      if (!diff.identical && diff.blockDelta > 12) {
        // A busy machine can raster one capture differently; real order dependence survives a recapture.
        await evaluate(probe, `window.__renderSeek(${(probeFrames[0] * fps.den) / fps.num})`);
        const again = pixelDiff(shots[0], await capture(probe));
        if (again.blockDelta < diff.blockDelta) diff = again;
      }
      const verdict = diff.identical ? 'identical' : diff.blockDelta <= 12 ? 'raster-noise' : 'order-dependent';
      Object.assign(determinism, { checked: true, frame: probeFrames[0], ...diff, verdict });
      if (verdict === 'order-dependent') report.warnings.push(`frame ${probeFrames[0]} changes after seeking away and back (8x8 block delta ${diff.blockDelta}): state depends on seek order (accumulated state, random, clocks, or unseeked media)`);
    }

    const deep = spec.codec.startsWith('prores') || spec.codec.endsWith('10bit');
    const processing = o.samples > 1 || o.scale > 1 || (deep && spec.kind === 'video');
    const process_ = processing ? { scale: o.scale, linear: o.blend === 'linear', alpha: o.transparent, depth: deep && spec.kind === 'video' ? 16 : 8 } : null;
    if (processing) pool = new Pool(Math.max(2, Math.min(12, os.availableParallelism() - pages.length)));
    const renderStart = performance.now();
    let hashes = [];
    let samples = 0;
    if (stills) {
      for (const [i, f] of frames.entries()) {
        const pngs = await captureFrame(pages[i % pages.length], f, meta);
        const target = path.join(out, `frame-${String(f).padStart(5, '0')}.png`);
        if (process_) await pool.run({ ...process_, depth: 8, pngs, out: target });
        else fs.writeFileSync(target, pngs[0]);
        samples += pngs.length;
      }
    } else if (spec.kind === 'png') {
      ({ hashes, samples } = await renderChunks(pages, frames, meta, { dir: out, processing: process_ && { ...process_, depth: 8 }, pool }));
    } else {
      const frameDir = path.join(path.dirname(out), `.${path.parse(out).name}.frames`);
      fs.rmSync(frameDir, { recursive: true, force: true });
      fs.mkdirSync(frameDir, { recursive: true });
      ({ hashes, samples } = await renderChunks(pages, frames, meta, { dir: frameDir, processing: process_, pool }));
      const audio = o.audio ? path.resolve(o.audio) : null;
      if (audio && spec.kind !== 'video') report.warnings.push('--audio ignored for GIF output');
      const args = ['-hide_banner', '-loglevel', 'error', '-y', '-framerate', `${fps.num}/${fps.den}`, '-start_number', String(frames[0]), '-i', path.join(frameDir, 'frame-%05d.png')];
      if (spec.kind === 'gif') args.push('-filter_complex', `[0:v]${spec.filters.join(',')}`, ...spec.args, out);
      else {
        if (audio) args.push('-i', audio);
        args.push('-vf', spec.filters.join(','), '-r', `${fps.num}/${fps.den}`, '-fps_mode', 'cfr', ...spec.args);
        if (audio) args.push('-map', '0:v:0', '-map', '1:a:0', '-af', `apad,atrim=0:${(frames.length / fps.value).toFixed(6)}`, ...spec.audio, '-shortest');
        args.push(out);
      }
      log(`  encoding ${spec.codec}`);
      await spawnFfmpeg(args);
      fs.rmSync(frameDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      report.audio = audio && spec.kind === 'video' ? audio : null;
    }
    const renderSeconds = elapsed(renderStart);

    const counts = await evaluate(probe, 'window.__renderCounts');
    const probeSeeks = Math.ceil(samples / pages.length);
    if (counts.random) report.warnings.push(`Math.random ran ${counts.random} times during seeks: output is not reproducible`);
    if (counts.clock > Math.max(8, probeSeeks / 4)) report.warnings.push(`Date.now/performance.now ran ${counts.clock} times during ${probeSeeks} seeks: state may depend on wall time`);
    const file = spec.kind === 'png' ? null : out;
    Object.assign(report, {
      mode: stills ? 'stills' : 'render',
      output: { path: out, kind: spec.kind, codec: spec.codec, ...(file ? { bytes: fs.statSync(file).size, sha256: sha256(fs.readFileSync(file)) } : {}), ...(spec.gifFps ? { gifFps: spec.gifFps } : {}) },
      settings: { quality: o.quality, blurSamples: o.samples, blurMode: o.samples > 1 ? o['blur-mode'] : 'off', shutter: o.samples > 1 ? o.shutter : 0, phase: o.samples > 1 ? o.phase : 0, blend: o.blend, scale: o.scale, transparent: o.transparent, workers: pages.length, gl: o.gl },
      frames: { first: frames[0], last: frames.at(-1), count: frames.length, capturedSamples: samples, samplesPerFrame: Number((samples / frames.length).toFixed(2)) },
      holds: holdsFrom(hashes, frames, meta),
      determinism,
      timing: { seconds: elapsed(started), renderSeconds, framesPerSecond: Number((frames.length / renderSeconds).toFixed(2)) },
    });
    const reportPath = path.resolve(o.report ?? (spec.kind === 'png' ? path.join(out, 'render.json') : `${out}.render.json`));
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
    for (const w of report.warnings) log(`warning: ${w}`);
    log(`done: ${frames.length} frames in ${report.timing.seconds}s -> ${out}`);
  } finally {
    await cleanup();
  }
}

if (isMainThread) {
  await main().catch((error) => {
    process.stderr.write(`error: ${error.message}\n`);
    process.exit(1);
  });
}
