// Composition runtime: one clock, the seek contract, seeded randomness, closed-form motion helpers,
// and a browser preview player. render.mjs drives the same seek path, so preview and render match.

const root = document.querySelector('[data-composition-id]');
if (!root) throw new Error('motion.js: add data-composition-id, data-width, data-height, data-fps, data-duration to the stage');
const [fpsNum, fpsDen = 1] = String(root.dataset.fps ?? '60').split('/').map(Number);

export const comp = Object.freeze({
  id: root.dataset.compositionId,
  width: Number(root.dataset.width),
  height: Number(root.dataset.height),
  fps: fpsNum / fpsDen,
  duration: Number(root.dataset.duration),
  frames: Math.round((Number(root.dataset.duration) * fpsNum) / fpsDen),
  root,
});
if (Math.abs(comp.frames - (comp.duration * fpsNum) / fpsDen) > 1e-6) throw new Error('motion.js: data-duration must be a whole number of frames');

// ---------- time ----------

/** Frames to seconds at the composition rate. Author cuts and beats in frames. */
export const f = (frames) => (frames * fpsDen) / fpsNum;
/** First frame on or before time t: put visual hits here so they never trail the audio. */
export const frameAt = (t) => Math.floor(t * comp.fps + 1e-9);
/** Beat n of a tempo, computed from the origin so it never drifts. */
export const beat = (n, bpm, offset = 0) => offset + (n * 60) / bpm;
/** Seconds needed to read text: max(0.83 s, chars / cps, 0.33 s per word); cps 17 for children; `twice` for standalone titles. */
export const readTime = (text, { cps = 20, twice = false } = {}) => {
  const words = text.trim().split(/\s+/).length;
  return twice ? Math.max(1.5, 0.5 + words / 2) : Math.max(0.83, text.length / cps, 0.33 * words);
};

// ---------- seek contract ----------

const timelines = [];
const hooks = [];
const waits = [];
let markReady;
const ready = new Promise((resolve) => { markReady = resolve; });
let warp = (t) => t;
window.__timelines = window.__timelines || {};
window.__motion = { meta: comp, ready, plan: [], hits: [] };

/** A paused GSAP timeline registered for seeking. Put every tween of the piece inside one. */
export function timeline(vars = {}) {
  if (!window.gsap) throw new Error('motion.js: load GSAP before creating timelines');
  const tl = window.gsap.timeline({ paused: true, ...vars });
  timelines.push(tl);
  // The renderer seeks this proxy with clock time; the timeline receives scene time (see timeWarp).
  window.__timelines[`${comp.id}-${timelines.length}`] = { pause: () => tl.pause(), seek: (t, quiet) => tl.seek(warp(t), quiet) };
  return tl;
}

/**
 * Remap clock time to scene time for every timeline and seek hook: hit-stops, freezes, speed ramps.
 * `fn` must be monotonic (non-decreasing). Returns `fn`, so tween positions after a freeze can be
 * written as `S(beat(8, 140))`. Impacts and the frame counter stay on clock time.
 */
export const timeWarp = (fn) => (warp = fn);

/**
 * Freeze scene time for `hold` seconds starting at clock time `at`: [{ at, hold }]. Use with timeWarp.
 * `.clock(s)` maps scene time back to clock time (the end of a freeze for a frozen instant), for impacts after a freeze.
 */
export const hitStop = (holds) => {
  const sorted = [...holds].sort((a, b) => a.at - b.at);
  const scene = (t) => t - sorted.reduce((sum, h) => sum + Math.min(Math.max(t - h.at, 0), h.hold), 0);
  scene.clock = (s) => sorted.reduce((t, h) => (h.at <= t ? t + h.hold : t), s);
  return scene;
};

/**
 * Declare the intended energy map: [{ name, at, profile }] in clock seconds, profiles from pace.js.
 * `render.mjs --analyze` measures each section's energy against it.
 */
export const plan = (sections) => { window.__motion.plan = sections; };

/** Register a draw function (canvas, WebGL, text counters). It receives (sceneTime, frame, clockTime) and must depend on nothing else. */
export const onSeek = (fn) => hooks.push(fn);

/** Delay readiness until a promise settles (fonts, images, models, decoded frames). */
export const wait = (promise) => waits.push(promise);

async function runHooks(t) {
  const frame = frameAt(t);
  const scene = warp(t);
  for (const fn of hooks) await fn(scene, frame, t);
}

async function seekAll(t) {
  for (const tl of timelines) tl.seek(warp(t), true);
  await runHooks(t);
  for (const a of document.getAnimations()) {
    a.pause();
    a.currentTime = t * 1000;
  }
}

window.__motion.seek = runHooks;

/** Call once after the scene is built. Rendering waits for this; previews start playing. */
export async function start() {
  await Promise.all(waits);
  await document.fonts.ready;
  await Promise.all([...document.images].map((img) => img.decode()));
  if (window.gsap) window.gsap.ticker.lagSmoothing(0);
  await seekAll(0);
  markReady();
  if (!window.__MOTION_RENDER__) preview();
}

// ---------- deterministic randomness and noise ----------

/** Stateless random in [0, 1): same (seed, i, j) gives the same value in any frame order or worker. */
export function rand(seed, i = 0, j = 0) {
  let s = (seed ^ Math.imul(i | 0, 0x9e3779b1) ^ Math.imul(j | 0, 0x85ebca77)) + 0x6d2b79f5;
  s = Math.imul(s ^ (s >>> 15), s | 1);
  s ^= s + Math.imul(s ^ (s >>> 7), s | 61);
  return ((s ^ (s >>> 14)) >>> 0) / 4294967296;
}
export const randRange = (seed, i, min, max, j = 0) => min + (max - min) * rand(seed, i, j);

/** Smooth 1D value noise in [-1, 1]; coherent over x, never per-frame white jitter. */
export function noise(seed, x) {
  const i = Math.floor(x);
  const u = x - i;
  const s = u * u * u * (u * (u * 6 - 15) + 10);
  const a = rand(seed, i) * 2 - 1;
  const b = rand(seed, i + 1) * 2 - 1;
  return a + (b - a) * s;
}

/** Noise that repeats exactly every `period` seconds: for perfect loops. */
export function loopNoise(seed, t, period, cycles = 3) {
  const phase = ((t / period) % 1) * cycles;
  const i = Math.floor(phase);
  const u = phase - i;
  const s = u * u * u * (u * (u * 6 - 15) + 10);
  const a = rand(seed, i % cycles) * 2 - 1;
  const b = rand(seed, (i + 1) % cycles) * 2 - 1;
  return a + (b - a) * s;
}

// ---------- closed-form motion ----------

/**
 * Damped spring step response from 0 to 1 at time t (seconds), mass 1.
 * Damping ratio ζ = damping / (2·√stiffness). Overshoot = exp(-ζπ/√(1-ζ²)).
 */
export function spring(t, { stiffness = 380, damping = 31.2, velocity = 0 } = {}) {
  if (t <= 0) return 0;
  const w0 = Math.sqrt(stiffness);
  const zeta = damping / (2 * w0);
  if (zeta < 1) {
    const wd = w0 * Math.sqrt(1 - zeta * zeta);
    const decay = Math.exp(-zeta * w0 * t);
    return 1 - decay * (Math.cos(wd * t) + ((zeta * w0 - velocity) / wd) * Math.sin(wd * t));
  }
  if (zeta === 1) return 1 - Math.exp(-w0 * t) * (1 + (w0 - velocity) * t);
  const r1 = -w0 * (zeta - Math.sqrt(zeta * zeta - 1));
  const r2 = -w0 * (zeta + Math.sqrt(zeta * zeta - 1));
  const c2 = (-velocity - r1) / (r2 - r1);
  return 1 - (1 - c2) * Math.exp(r1 * t) - c2 * Math.exp(r2 * t);
}

/** Seconds until a spring stays within `tolerance` of its target. */
export function springSettle(config = {}, tolerance = 0.001) {
  let last = 0;
  for (let t = 0; t < 10; t += 1 / 240) if (Math.abs(1 - spring(t, config)) > tolerance) last = t;
  return last + 1 / 240;
}

/** A GSAP ease that follows a spring; use with duration = springSettle(config). */
export function springEase(config = {}) {
  const T = springSettle(config);
  return { ease: (p) => spring(p * T, config), duration: T };
}

/**
 * Camera shake from impacts with the trauma model: shake = trauma², driven by coherent noise.
 * hits = [{ t, amount }]; trauma decays linearly at `decay` per second.
 */
export function shake(t, hits, { seed = 1, decay = 1.6, maxX = 18, maxY = 12, maxRot = 1.2, freq = 16 } = {}) {
  let trauma = 0;
  let last = 0;
  for (const hit of hits) {
    if (hit.t > t) break;
    trauma = Math.min(1, Math.max(0, trauma - decay * (hit.t - last)) + hit.amount);
    last = hit.t;
  }
  trauma = Math.max(0, trauma - decay * (t - last));
  const s = trauma * trauma;
  return { x: maxX * s * noise(seed, t * freq), y: maxY * s * noise(seed + 1, t * freq), rotation: maxRot * s * noise(seed + 2, t * freq) };
}

/** Quantize time for a stepped, hand-made look; 12 fps holds 5 frames at 60 fps. */
export const stepped = (t, rate = 12) => Math.floor(t * rate + 1e-9) / rate;

// ---------- preview player (browser only) ----------

function preview() {
  const params = new URLSearchParams(location.search);
  const wrap = document.createElement('div');
  wrap.style.cssText = 'position:fixed;inset:0;display:grid;place-items:center;overflow:hidden;background:#111';
  root.parentNode.insertBefore(wrap, root);
  wrap.appendChild(root);
  const fit = () => {
    const s = Math.min(innerWidth / comp.width, (innerHeight - 28) / comp.height);
    root.style.transform = `scale(${s})`;
    root.style.transformOrigin = 'center';
    root.style.flex = 'none';
  };
  fit();
  addEventListener('resize', fit);
  const hud = document.createElement('div');
  hud.style.cssText = 'position:fixed;left:8px;bottom:6px;font:12px/1.4 ui-monospace,monospace;color:#aaa;z-index:9;pointer-events:none';
  if (!params.has('clean')) document.body.appendChild(hud);
  let t = Number(params.get('t') ?? 0);
  let playing = !params.has('frame');
  let speed = 1;
  let last = performance.now();
  if (params.has('frame')) t = f(Number(params.get('frame')));
  const step = (frames) => {
    playing = false;
    t = Math.min(Math.max(f(frameAt(t) + frames), 0), f(comp.frames - 1));
  };
  addEventListener('keydown', (e) => {
    if (e.key === ' ') playing = !playing;
    else if (e.key === 'ArrowRight') step(e.shiftKey ? 10 : 1);
    else if (e.key === 'ArrowLeft') step(e.shiftKey ? -10 : -1);
    else if (e.key === 'Home') t = 0;
    else if (e.key === '[') speed = Math.max(0.125, speed / 2);
    else if (e.key === ']') speed = Math.min(1, speed * 2);
    else return;
    e.preventDefault();
  });
  const loop = async (now) => {
    if (playing) t = (t + ((now - last) / 1000) * speed) % comp.duration;
    last = now;
    await seekAll(t);
    hud.textContent = `${playing ? '▶' : '❚❚'} ${t.toFixed(3)}s  frame ${frameAt(t)}/${comp.frames - 1}  ${comp.fps} fps  x${speed}  [space] play  [←/→] frame  [shift] ×10  [ [ ] ] speed`;
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
