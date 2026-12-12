# Technique catalog

Read when implementing a transition, text effect, vector move, camera, effect, physical motion, data or UI motion, loop, or audio-reactive visual. Seek class: **P** pure function of t; **B** bake a per-frame table from t = 0, then look up; **X** nondeterministic as shipped, replace before rendering. Cost is for realtime preview; offline renders turn cost into time.

`assets/starter/moves.js` already implements the common moves (masked reveal, exit, slam, impact stack, whip, wipe, counter, beat words, push); start there and use this catalog for everything else.

Routes: DOM/CSS for text, UI mocks, and layout-driven moves (transform, opacity, clip-path); SVG for vector drawing, morphs, and path motion; Canvas 2D for up to ~10⁴ simple sprites; WebGL/three.js for 10⁴+ particles, shaders, raster transitions, post effects, and 3D cameras; Lottie for imported After Effects work.

## Transitions

| Technique | Communicates | Route | Seek |
|---|---|---|---|
| Hard cut | rhythm, a clean break | toggle at the cut frame; cut on the onset frame | P |
| Match cut | continuity of shape, position, or motion | measure anchor rects once after fonts load; align them; carry the motion vector across | P |
| Smash cut | tonal shift, impact | hard cut plus an audio hit; optional 1-3 frame white frame (counts toward flash limits) | P |
| Crossfade | time passing, loose association | fade only the incoming layer over an opaque outgoing one, or both with `mix-blend-mode: plus-lighter` in `isolation: isolate` (a plain two-sided fade dips to 75%) | P |
| Dip to color | chapter end (black), energy (white) | solid overlay 0 → 1 → 0, holding a few frames | P |
| Push / slide | spatial navigation | both scenes in one strip translated by one eased value so they stay glued | P |
| Whip pan | high-energy change of topic or place | 4-8 frame push of ≥ 1 frame width with real motion blur (`--blur 64`); CSS `blur()` is isotropic, so for a live preview use SVG `feGaussianBlur stdDeviation="σ 0"` | P |
| Punch-in / zoom-through | "go inside", emphasis | scale about the target with `expoScale(1, k)`; above ~2× swap in a higher-resolution source; `will-change` locks raster resolution and blurs zooms | P |
| Mask / shape wipe | editorial, graphic direction | `clip-path: inset() / polygon() / shape()`: same function and vertex count at both ends; soft edges with `mask-image` gradients and an `@property` stop; brush wipes with SVG `<mask>` | P (preload masks) |
| Iris | focus on a point, playful | `clip-path: circle(r at x y)` with px radii (keywords do not interpolate); full cover radius = distance to the farthest corner | P |
| Shared element / morph | identity across states | GSAP Flip (`getState` → change DOM → `Flip.from`, returns a seekable timeline); View Transitions with paused pseudo-element animations | P with fixed layout |
| Liquid / blob | organic, playful | SVG goo: `feGaussianBlur` σ ≈ 10 → `feColorMatrix` alpha row `0 0 0 18 -7` → composite source; or WebGL SDF metaballs | P |
| Glitch | digital failure | block offsets, RGB split, line tears keyed by `rand(seed, row, floor(t * fps / hold))`; CSS: duplicated layers with `clip-path: inset()` slices | X as shipped in three GlitchPass and pmndrs GlitchEffect; P when rewritten |
| Light leak / film burn | warmth, analog energy | leak footage as frames blended `screen`, or procedural warm gradients plus noise; gl-transitions `FilmBurn` | P |
| Luma / texture reveal | reveal ordered by brightness | `smoothstep(p - soft, p, luma)` (soft version of gl-transitions `luma`) | P |
| Raster transitions | 100+ looks under one `progress` | gl-transitions shaders driven by `ease(clamp((t - t0) / d))`; DOM sources need textures (render both scenes to canvas, three r184 `HTMLTexture`, or HTML-in-Canvas where available); ffmpeg `xfade` works on separately rendered clips | P |

## Typography

| Technique | Route | Notes |
|---|---|---|
| Line, word, or character stagger | `SplitText.create(el, { type: 'lines,words', mask: 'lines' })`, then `from(split.lines, { yPercent: 100, stagger })` | split after fonts load at the final width; `font-kerning: none`; `aria: 'auto'` for live pages |
| Mask reveal | SplitText `mask` wrappers (overflow clip) | pad masks for descenders and italics |
| Scramble / decode | custom: character i = revealed ? target[i] : charset[rand(seed, i, floor(t × rate))], monospace or fixed-width spans | GSAP ScrambleText uses Math.random (X) |
| Typewriter | `text.slice(0, floor(cps × (t - t0)))`, caret on when `floor(t × 2) % 2 === 0` | P |
| Counters | tween a number, round per frame, `Intl.NumberFormat`, `font-variant-numeric: tabular-nums`, ease-out so last digits settle | P |
| Variable-font axes | prefer `font-weight`/`font-stretch`; `wght` changes widths and reflows paragraphs, so animate single words or use a grade (GRAD) axis | P |
| Kinetic layouts | absolutely placed words, transforms only, hero word at 2-4× scale against supporting words, layout computed once | P |
| Text on a path | SVG `<textPath startOffset>`, or MotionPath per character with `autoRotate` | P |
| Highlight or underline draw | inline `background-size: 0% 100%` → `100% 100%` with `box-decoration-break: clone`; hand-drawn via `pathLength="1"` dashoffset or DrawSVG | P |
| Word-by-word captions | word timestamps → pages of 1-3 words; active word inside a stable block (better comprehension than single-word pops) | P |
| Crawls and credits | integer px per frame (e.g. 4, never 3.5) and fit the length, not the speed | fractional steps shimmer |

## Vector and shape

- Stroke drawing: DrawSVG `"0% 100%"` (needs an existing stroke; Firefox draws short, use 102%), or `pathLength="1"` with `stroke-dasharray: 1; stroke-dashoffset: 1 → 0`. Trim paths = animate both ends.
- Morphing: MorphSVG with `type: 'rotational'` to avoid kinks, a numeric `shapeIndex` (`"auto"` is slow), `precompile` for long timelines. CSS `d` morphs fail in Safari; CSS `path()`/`shape()` need identical command lists. flubber handles single subpaths without holes.
- Motion along a path: MotionPathPlugin (`align`, `alignOrigin: [0.5, 0.5]`, `autoRotate`, `curviness`); CSS `offset-path` creates a stacking context and is not composited in Chrome.
- Repeaters: index-driven copies (`angle_i = i × 360 / N`, `delay_i = i × d`) with `gsap.utils.distribute`.
- Line boil: SVG `feTurbulence` + `feDisplacementMap`, step the seed on twos (`1 + floor(frame / 2) % 3`). Heavy over large areas.

## Camera and depth

- CSS 3D: `perspective` on the parent plus `transform-style: preserve-3d`; flattening properties are listed in `composition.md`.
- Parallax uses layer shift = camera shift × k. Start with foreground 1.0, middle 0.75 and background 0.5 to stay within the 2:1 design limit in `qa.md`. Keep labels attached to their planes.
- Ken Burns and 2.5D photos: slow ExpoScale zooms, 5-10 s per still, sources ≥ output × max scale; 2.5D = cut-out layers or a depth-displaced plane, dolly only a few percent.
- three.js paths: `CatmullRomCurve3(points, closed, 'centripetal')`, `getPointAt(ease(u))` for constant speed, look target from a second curve; `AnimationMixer.setTime(t)`; never `MathUtils.damp` (stateful).
- Depth of field and bloom (pmndrs `DepthOfFieldEffect`, `BloomEffect` with `mipmapBlur`) are expensive live, fine offline; drive focus and intensity from t.
- Shake: `shake(t, hits)` from `motion.js` (`timing-easing.md`).

## Effects and texture

- Particles: closed form per particle `p = p0 + v0·τ + ½gτ²` with τ = t − birth (mod life for loops), all parameters from `rand(seed, i, k)`; GPU instancing for 10⁵+. Collisions or flocking: simulate at a fixed step from t = 0 and store per-frame arrays (B).
- Trails and echo: redraw the scene at `t − k × lag` with falling opacity (P). A feedback buffer is stateful.
- Motion blur: use the renderer's shutter (`--blur`); fake blur in-page only for live previews.
- RGB split / chromatic aberration: shader offsets, radially scaled; CSS: three tinted copies blended `screen`.
- Grain and dither: `hash(pixel, frame)` at output resolution; supersampling averages grain away, so add grain after downscale or keep it coarse; grain costs bitrate (x264 `-tune grain`).
- Bloom and halation: thresholded highlights, blurred and added (halation tinted red-orange); half-float buffers.
- Scanlines, CRT, VHS: integer-pixel scanline periods (no moiré), chroma bleed, tracking jitter from `rand(seed, row, frame)`.
- Noise displacement: SVG `feTurbulence` or WebGL simplex (stegu webgl-noise, MIT); integer hashes (PCG) agree across GPUs, `fract(sin())` does not. LYGIA is non-commercial without a license.
- Light rays: radial blur from the light position (GPU Gems 3 ch. 13; pmndrs `GodRaysEffect`).
- Gradient mesh: stacked `radial-gradient`s with `@property`-registered positions and colors (repaints every frame), or a WebGL noise-warped field.
- Glass and backdrop blur: expensive with radius and area; animate between pre-blurred levels.

## Physical motion

- Squash and stretch: area-preserving, oriented to velocity (`atan2(vy, vx)`); CustomBounce with `squash` and `squashID`.
- Follow-through chains: `angle_i(t) = parentAngle(t − i × lag) × a^i` (lagged samples of a pure function).
- Springs and retargets: closed form plus superposition (`spring()` in `motion.js`); bounce sequences: heights × e² per bounce, times × e (geometric series, so the total duration is solvable).
- Throws: `x(t) = x0 + (v0/k)(1 − e^(−kt))`, landing at `x0 + v0/k`.
- Cloth, hair, flags: closed-form waves `A·sin(kx − ωt)·falloff(x)`, or bake a Verlet simulation.

## Data and UI

- Charts: keyed joins for object constancy; animate related views only (filter, sort, re-encode) and cut or crossfade unrelated datasets; evaluate `d3.interpolate*` at eased `p(t)` per frame (d3 transitions run on rAF and wall time); `d3-interpolate-path` for lines with different point counts.
- Progress: `scaleX` with a left origin, never `width`.
- Cursor choreography in a reconstruction uses a slight arc and 150-300 ms dwell before a click. Match the real pressed state. If unspecified, try scale 0.97 on the control and reserve a ripple for clicks that would otherwise be missed.
- UI mocks: hover, focus, and pressed states as classes set from t; typing by slicing text; scrolling by translating content.

## Loops

- Frames 0..N−1 with `t = frame / N × period`; never render frame N (it duplicates frame 0 and hitches).
- Integer harmonics only (`sin(2π × k × t / period)`); `loopNoise()` from `motion.js` or 4D noise on a circle for fields; particle births mod N.
- Seam check: frame N−1 → frame 0 changes like any other consecutive pair (position, velocity, phase); audio loop length = N / fps exactly.
- `yoyo` reverses both path and ease and reads as a rewind on directional motion; prefer cyclic motion.

## Audio-reactive

Analyze audio offline into per-frame data (`audio.md`), smooth with attack and release offline, then read `data[frame]` in a seek hook. A live `AnalyserNode` depends on call timing and is not deterministic.

## Snippets

```js
// Seeded scramble that refreshes at `rate` per second whatever the fps.
const CH = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%&';
const scramble = (target, t, t0, dur, rate = 20, seed = 7) => {
  const p = Math.min(Math.max((t - t0) / dur, 0), 1), shown = Math.floor(p * target.length), tick = Math.floor(t * rate);
  let s = '';
  for (let i = 0; i < target.length; i++) s += i < shown || target[i] === ' ' ? target[i] : CH[Math.floor(rand(seed, i, tick) * CH.length)];
  return s;
};
// Attack/release envelope computed once over per-frame RMS; the scene reads env[frame].
const envelope = (x, fps, attackMs = 10, releaseMs = 250) => {
  const a = 1 - Math.exp(-1000 / (attackMs * fps)), r = 1 - Math.exp(-1000 / (releaseMs * fps));
  const y = new Float32Array(x.length);
  let v = 0;
  for (let i = 0; i < x.length; i++) { v += (x[i] - v) * (x[i] > v ? a : r); y[i] = v; }
  return y;
};
// Iris radius that always covers the frame from (cx, cy).
const irisRadius = (cx, cy, W, H) => Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy));
```

```glsl
// Soft luma transition (gl-transitions contract).
uniform sampler2D luma; uniform float softness; // = 0.1
vec4 transition(vec2 uv) {
  float p = progress * (1.0 + softness);
  float m = smoothstep(p - softness, p, texture2D(luma, uv).r);
  return mix(getToColor(uv), getFromColor(uv), m);
}
```
