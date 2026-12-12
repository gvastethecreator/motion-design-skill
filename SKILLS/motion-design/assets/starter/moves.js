// Tuned motion-design moves on the composition clock. Each move adds tweens to a timeline at a
// position and returns the time its key moment lands, so beats chain by value instead of by guess.
// Defaults are house values from references/craft.md; pass options to tune per piece.
import { comp, f, frameAt, onSeek, shake } from './motion.js';

const el = (x) => (typeof x === 'string' ? document.querySelector(x) : x);
const clamp01 = (x) => Math.min(Math.max(x, 0), 1);

/** Masked rise of split lines or words (SplitText with `mask`). Returns when the last part lands. */
export function reveal(tl, parts, at, { duration = 0.7, stagger = f(4), ease = 'expo.out', from = 110 } = {}) {
  const list = gsap.utils.toArray(parts);
  tl.fromTo(list, { yPercent: from }, { yPercent: 0, duration, stagger, ease }, at);
  return at + duration + stagger * (list.length - 1);
}

/** Group exit: accelerates away, shorter than the entrance, first part leads. Returns when the last part is gone. */
export function leave(tl, parts, at, { duration = 0.3, stagger = f(2), ease = 'power3.in', yPercent = -110, fade = true } = {}) {
  const list = gsap.utils.toArray(parts);
  tl.to(list, { yPercent, ...(fade && { opacity: 0 }), duration, stagger, ease }, at);
  return at + duration + stagger * (list.length - 1);
}

/**
 * Heavy landing: falls from `from`× scale on an accelerating curve, squashes on contact, rebounds once.
 * Returns the contact time; give it to impacts().hit() so every channel lands on that frame. On frame-wide type keep
 * `from` ≤ 2 and `squash` ≤ 0.06: blurred giant edges sweep many screen cells and add flashes next to the impact flash.
 */
export function slam(tl, target, at, { from = 2, duration = 0.2, squash = 0.06, settle = 0.45 } = {}) {
  const contact = at + duration;
  tl.fromTo(target, { scale: from }, { scale: 1, duration, ease: 'expo.in' }, at)
    .fromTo(target, { opacity: 0 }, { opacity: 1, duration: duration * 0.5, ease: 'power1.out' }, at)
    .fromTo(target, { scaleX: 1 + squash, scaleY: 1 - squash }, { scaleX: 1, scaleY: 1, duration: settle, ease: 'back.out(2.5)', immediateRender: false }, contact);
  return contact;
}

/**
 * Impact stack: one hit() lands trauma shake, a scale punch, and an optional white flash on the same frame.
 * `camera` is a wrapper no timeline tweens (put the animated camera inside it); `flash` is a full-stage
 * overlay. `punch` is the scale kick at trauma 1; each hit kicks punch × amount. Flashes closer than fps/3 + 1 frames to the previous flash are dropped (≤ 3 per second);
 * shake and punch still fire. Hit times are clock seconds.
 */
export function impacts({ camera, flash, seed = 1, punch = 0.08, peak = 0.85, flashFrames = 3, ...shakeOptions } = {}) {
  const cam = el(camera);
  const overlay = el(flash);
  const gap = Math.floor(comp.fps / 3) + 1;
  const hits = [];
  onSeek((scene, frame, t) => {
    const s = shake(t, hits, { seed, ...shakeOptions });
    let kick = 0;
    let glow = 0;
    for (const h of hits) {
      const age = t - h.t;
      if (age < 0) break;
      kick += h.punch * Math.exp(-age / 0.12);
      const since = frame - frameAt(h.t);
      if (h.flashes && since < flashFrames) glow = Math.max(glow, peak * (1 - since / flashFrames));
    }
    if (cam) gsap.set(cam, { x: s.x, y: s.y, rotation: s.rotation, scale: 1 + kick });
    if (overlay) gsap.set(overlay, { opacity: glow });
  });
  return {
    /** Register an impact; amount is trauma (0.1-0.2 small, 0.5 big, 1 max). Returns t. */
    hit(t, amount = 0.5, { flash: wantFlash = Boolean(overlay), punch: p = punch * amount } = {}) {
      hits.push({ t, amount, punch: p, wantFlash });
      hits.sort((a, b) => a.t - b.t);
      let last = -Infinity;
      for (const h of hits) {
        h.flashes = h.wantFlash && frameAt(h.t) - last >= gap;
        if (h.flashes) last = frameAt(h.t);
        else if (h.wantFlash) console.warn(`moves.js: flash at ${h.t}s dropped; flashes need ${gap} frames between onsets`);
      }
      window.__motion.hits = hits.map(({ t: at, amount: a }) => ({ t: at, amount: a }));
      return t;
    },
  };
}

/**
 * Whip transition: `out` accelerates off-screen and `incoming` arrives from the opposite side at the same
 * peak speed, so velocity carries through the cut. Render with --blur 64. Returns the landing time.
 */
export function whip(tl, out, incoming, at, { duration = f(16), dir = -1, distance = comp.width } = {}) {
  const half = duration / 2;
  tl.to(out, { x: dir * distance, duration: half, ease: 'expo.in' }, at)
    .fromTo(incoming, { x: -dir * distance }, { x: 0, duration: half, ease: 'expo.out' }, at + half);
  return at + duration;
}

/** Hard-edged wipe reveal starting at edge `from` ('left' | 'right' | 'top' | 'bottom'). Returns the end. */
export function wipe(tl, target, at, { duration = 0.5, from = 'left', ease = 'expo.inOut' } = {}) {
  const hidden = { left: 'inset(0% 100% 0% 0%)', right: 'inset(0% 0% 0% 100%)', top: 'inset(0% 0% 100% 0%)', bottom: 'inset(100% 0% 0% 0%)' }[from];
  tl.fromTo(target, { clipPath: hidden }, { clipPath: 'inset(0% 0% 0% 0%)', duration, ease }, at);
  return at + duration;
}

/**
 * Number counting to `to` in tabular figures, settling on an ease-out. Times are scene seconds. Returns the end.
 * `rate` caps value changes per second: large digits that change every frame flash, so keep it ≤ 4 for type over ~120 px.
 */
export function counter(target, at, duration, to, { from = 0, ease = 'expo.out', rate = 4, format = (n) => Math.round(n).toLocaleString('en-US') } = {}) {
  const node = el(target);
  const curve = gsap.parseEase(ease);
  node.style.fontVariantNumeric = 'tabular-nums';
  onSeek((t) => {
    const p = clamp01(Math.floor((t - at) * rate + 1e-9) / (duration * rate));
    node.textContent = format(from + (to - from) * curve(p));
  });
  return at + duration;
}

/**
 * Kinetic words that land on given scene times (beats): each word is fully opaque on its landing frame and
 * shrinks from `pop`× scale on a decelerating curve. Returns the last landing time.
 */
export function beatWords(tl, words, times, { pop = 1.35, duration = f(12), ease = 'expo.out' } = {}) {
  const list = gsap.utils.toArray(words);
  list.forEach((word, i) => {
    const start = f(frameAt(times[i]) - 1);
    tl.fromTo(word, { opacity: 0 }, { opacity: 1, duration: f(1), ease: 'none' }, start)
      .fromTo(word, { scale: pop }, { scale: 1, duration, ease }, start);
  });
  return times[list.length - 1];
}

/** Moving hold: a slow constant push so a held frame keeps breathing. Returns the end. */
export function push(tl, target, at, duration, { scale = 1.04, ease = 'none' } = {}) {
  tl.fromTo(target, { scale: 1 }, { scale, duration, ease, immediateRender: false }, at);
  return at + duration;
}
