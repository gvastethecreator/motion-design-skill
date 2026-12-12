// Energy profiles as tokens for video, presentation, and hero motion (seconds; GSAP ease names).
// Starting points from design-system tokens, animation practice, and perception research;
// tune by eye per piece. UI micro-interactions run shorter (see references/web-runtime.md).
//
// enter/exit/move: primary move durations (exits ≈ 0.4-0.7 × entrances).
// ease/exitEase/moveEase: entrance, exit, on-screen or camera curves.
// overshoot: spatial only, never on opacity or color. stagger: per item.
// hold: minimum still time after a landing (text also needs readTime()).
// shot: typical seconds per shot or scene. shutter/blur: render.mjs --shutter / --blur.

export const PACE = {
  subtle: {
    feel: 'informative, low salience; nothing performs',
    enter: 0.45, exit: 0.3, move: 0.5, ease: 'power2.out', exitEase: 'power2.in', moveEase: 'power2.inOut',
    overshoot: 0, stagger: 0.03, hold: 2, shot: [4, 6], shutter: 90, blur: 8,
    camera: 'locked or under 2% drift per 5-10 s',
  },
  smooth: {
    feel: 'continuous, velocity-matched, no hard stops',
    enter: 0.6, exit: 0.4, move: 0.8, ease: 'power3.out', exitEase: 'power2.in', moveEase: 'power2.inOut',
    overshoot: 0.01, stagger: 0.06, hold: 1.5, shot: [2.5, 4], shutter: 180, blur: 16,
    camera: 'continuous eased dolly or pan; match cuts and overlaps',
  },
  elegant: {
    feel: 'slow, restrained, long soft landings, few movers',
    enter: 0.9, exit: 0.6, move: 1.2, ease: 'expo.out', exitEase: 'power2.in', moveEase: 'sine.inOut',
    overshoot: 0, stagger: 0.1, hold: 3, shot: [3, 6], shutter: 180, blur: 16,
    camera: 'push-in 2-5% per shot, rack focus, dissolves 0.5-1 s',
  },
  snappy: {
    feel: 'decisive, instant, short tail',
    enter: 0.22, exit: 0.15, move: 0.3, ease: 'power4.out', exitEase: 'power3.in', moveEase: 'power3.inOut',
    overshoot: 0.01, stagger: 0.025, hold: 1, shot: [1, 2], shutter: 120, blur: 16,
    camera: 'quick 6-10 frame zoom-ins, whip pans',
  },
  dynamic: {
    feel: 'layered moves, strong speed contrast, steady flow of events',
    enter: 0.38, exit: 0.25, move: 0.45, ease: 'expo.out', exitEase: 'expo.in', moveEase: 'expo.inOut',
    overshoot: 0.05, stagger: 0.05, hold: 0.8, shot: [1, 2], shutter: 180, blur: 32,
    camera: 'constant push, parallax, 2-8° rolls',
  },
  aggressive: {
    feel: 'violent contrast: slams, impacts, freezes, shake',
    enter: 0.14, exit: 0.1, move: 0.2, ease: 'circ.out', exitEase: 'expo.in', moveEase: 'expo.inOut',
    overshoot: 0.12, stagger: 0.015, hold: 0.5, freeze: 4 / 60, shot: [0.3, 1], shutter: 270, blur: 64,
    camera: 'trauma shake on hits, crash zooms, whip pans; ≤ 3 flashes per second',
  },
  playful: {
    feel: 'elastic, squash and stretch, character',
    enter: 0.5, exit: 0.3, move: 0.55, ease: 'back.out(1.7)', exitEase: 'back.in(1.4)', moveEase: 'power2.inOut',
    overshoot: 0.1, stagger: 0.07, hold: 1, shot: [1.5, 3], shutter: 180, blur: 16, squash: 0.15,
    camera: 'bouncy zooms, ±3-5° tilts',
  },
  cinematic: {
    feel: 'weight, scale, depth, slow reveals, hard hits',
    enter: 1, exit: 0.7, move: 2.5, ease: 'expo.out', exitEase: 'power2.in', moveEase: 'sine.inOut',
    overshoot: 0, stagger: 0.15, hold: 2.5, shot: [2, 6], shutter: 180, blur: 32, fps: 24,
    camera: 'dolly or crane, 3+ parallax layers, ExpoScale zooms',
  },
  mechanical: {
    feel: 'constant speed, exact stops, quantized to a grid',
    enter: 0.3, exit: 0.3, move: 0.4, ease: 'power4.out', exitEase: 'power4.in', moveEase: 'none',
    overshoot: 0, stagger: 2 / 60, hold: 1, shot: [1, 3], shutter: 45, blur: 4,
    camera: 'locked-off, orthographic, constant-speed tracks',
  },
  organic: {
    feel: 'continuous deformation, follow-through, never fully still',
    enter: 0.9, exit: 0.6, move: 1.4, ease: 'sine.out', exitEase: 'sine.in', moveEase: 'sine.inOut',
    overshoot: 0.08, stagger: 0.1, hold: 1.5, shot: [2, 5], shutter: 220, blur: 16,
    camera: 'floating noise at 0.1-0.3 Hz',
  },
  glitch: {
    feel: 'discontinuous, stuttering, digital',
    enter: 0.1, exit: 0.06, move: 0.15, ease: 'steps(4)', exitEase: 'steps(3)', moveEase: 'steps(6)',
    overshoot: 0, stagger: 0, hold: 0.3, shot: [0.1, 0.5], shutter: 0, blur: 1,
    camera: 'pixel jitter from rand(seed, row, step); bursts of 1-4 frames',
  },
  stepped: {
    feel: 'drawn, held poses, boiling lines, smears',
    enter: 0.5, exit: 0.35, move: 0.6, ease: 'power2.out', exitEase: 'power2.in', moveEase: 'power2.inOut',
    overshoot: 0.15, stagger: 1 / 12, hold: 1, shot: [1.5, 4], shutter: 0, blur: 1, steps: 12,
    camera: 'smooth camera, stepped subjects (stepped(t, 12) holds 5 frames at 60 fps)',
  },
  dreamy: {
    feel: 'slow drift, low gravity, soft focus',
    enter: 2, exit: 1.5, move: 4, ease: 'sine.out', exitEase: 'sine.in', moveEase: 'sine.inOut',
    overshoot: 0.02, stagger: 0.3, hold: 4, shot: [4, 10], shutter: 300, blur: 32,
    camera: 'slow float at 0.05-0.2 Hz, long dissolves',
  },
  heavy: {
    feel: 'mass: wind-up, accelerating fall, abrupt stop, impact',
    windup: 0.35, enter: 0.22, exit: 0.3, move: 0.5, ease: 'expo.in', exitEase: 'power3.in', moveEase: 'power3.inOut',
    settle: 0.45, settleEase: 'back.out(1)', overshoot: 0.037, stagger: 0.05, hold: 0.15, shot: [1.5, 3], shutter: 180, blur: 32,
    camera: 'impact shake (trauma ≈ 0.5, fast decay), kick toward the impact, dust 2-4 frames later',
  },
};

/** A profile with every duration multiplied: use > 1 for larger travel or screen area, < 1 for small elements. */
export function pace(name, scale = 1) {
  const p = PACE[name];
  if (!p) throw new Error(`unknown pace "${name}"; use one of ${Object.keys(PACE).join(', ')}`);
  const timed = ['enter', 'exit', 'move', 'stagger', 'hold', 'windup', 'settle', 'freeze'];
  return Object.fromEntries(Object.entries(p).map(([k, v]) => [k, timed.includes(k) ? v * scale : v]));
}
