# HTML composition contract

For HTML timelines, every visual state must be a pure function of time `t`. Any frame in any order on any worker gives the same pixels.

## Project layout

Only for a new starter project, copy `assets/starter/` into a new folder outside the skill, run `npm install` there (GSAP is pinned in `package.json`) and use `PROJECT.md` as the working record. Keep fonts, images, models, audio and data local. Rendering must work without network access or an authenticated URL.

| File | Role |
|---|---|
| `index.html` | Stage root and markup. One composition per HTML file. |
| `style.css` | Fixed-pixel stage, fonts via `@font-face` with `font-display: block`. |
| `motion.js` | Runtime: clock helpers, seek contract, seeded randomness, springs, shake, preview player. Do not fork it per piece; extend in `scene.js`. |
| `pace.js` | Energy profiles as tokens (see `pace-profiles.md`). |
| `moves.js` | Tuned moves: `reveal`, `leave`, `slam`, `impacts`, `whip`, `wipe`, `counter`, `beatWords`, `push`. Each returns the time its key moment lands. Prefer them to hand-written equivalents; extend them in `scene.js`. |
| `scene.js` | The piece: timelines, seek hooks, `plan()`, then `start()`. The starter's scene is a demo of the energy arc; replace its content and keep its idioms. |

Preview with `node <skill>/scripts/render.mjs index.html --serve` and open the printed URL: modules, `fetch`, fonts, and media need http, so never judge a piece from `file://`. Keys: space, ←/→ one frame, shift ×10, `[`/`]` speed; `?t=2.5`, `?frame=150`, `?clean`.

## Root element

```html
<main id="stage" data-composition-id="main" data-width="1920" data-height="1080" data-fps="60" data-duration="6">
```

- Width/height in CSS px; the stage is exactly that size and never reads the window size (`vw`, `vh`, media queries). Use even dimensions for 4:2:0 delivery.
- `data-fps`: integer or rational (`60000/1001`, `24000/1001`). `data-duration` × fps must be a whole number of frames.
- A new aspect or format is a recomposition (new root attributes, new layout), not a crop.
- The attribute names match HyperFrames, so the same file can move to that engine if a project needs its audio or Studio tooling.

## Time sources and how each seeks

| Source | Rule |
|---|---|
| GSAP | Build every tween inside `timeline()` from `motion.js` (paused, registered). The renderer calls `tl.seek(t, true)`: callbacks (`call`, `onUpdate`, `onComplete`) never run, so keep state in tweens/`set` and draw derived state in a seek hook. |
| Seek hooks | `onSeek((t, frame, clock) => draw(t))` for canvas, WebGL, counters, scramble text, particles. `t` is scene time, `clock` the unwarped time. They run after GSAP, so they may read tweened values. |
| Time warp | `timeWarp(hitStop([{ at, hold }]))` (or any monotonic function) remaps clock time to scene time for every timeline and hook: hit-stops, freezes, speed ramps. It returns the function, so place later tweens at `S(clockTime)`; `S.clock(sceneTime)` maps back for impacts. CSS animations and the frame counter stay on clock time. |
| CSS `@keyframes` / WAAPI | Allowed; the renderer pauses every `document.getAnimations()` entry and sets `currentTime = t`. Declare them from load with `animation-delay` on the composition clock. No state-triggered CSS transitions. |
| Canvas 2D / WebGL / Three.js | Redraw the whole frame from `t` in a seek hook. No `setAnimationLoop`, `Clock`, `Timer`, or `composer.render()` without an explicit delta. Set shader time uniforms from `t`. |
| Lottie | `anim.goToAndStop(frame, true)` with `autoplay: false`; dotLottie `setFrame()` with `freezeOnOffscreen: false` and its DPR set to the capture scale. |
| Video footage | `<video>` does not seek frame-accurately. Pre-extract frames (`ffmpeg -i clip.mp4 -vf fps=60 frames/%05d.png`), swap `img.src` in a seek hook; the renderer waits for image decode. |
| Audio | Not seeked in the page. Mux the final mix with `render.mjs --audio`; analyze music offline (`audio.md`). |

Wait for every asset with `wait(promise)` before `start()`: fonts (`document.fonts.load('700 120px Family')`), image decodes, models, JSON data, extracted frames. The renderer waits for `window.__motion.ready`, which `start()` resolves.

## Determinism rules

- Randomness: `rand(seed, i, j)` from `motion.js`, never `Math.random`. GSAP `random()`, `"random(a,b)"` strings, `stagger: { from: 'random' }`, `CustomWiggle` random type, `RoughEase` randomize, and ScrambleText all use `Math.random`: precompute seeded values or write the effect yourself (`techniques.md`).
- Clocks: never read `Date.now()` or `performance.now()` to drive visuals. The renderer counts such calls during seeks and warns.
- State: no accumulation across frames (velocity integration, feedback buffers, `MathUtils.damp`, physics stepping). Use closed forms (`spring()`, ballistic formulas, geometric bounce series) or bake a per-frame table from t = 0.
- Noise: `noise(seed, x)` for coherent motion, `loopNoise()` for perfect loops; never per-frame white jitter.
- Fonts and layout: split text (SplitText) and measure rects only after fonts load, at the final stage size. Set `font-kerning: none` on split text.

## GSAP traps that cost real renders

- Several `fromTo`/`from` tweens on the same property: each renders its start state immediately at time 0, so the last-created one wins before its turn. Set `immediateRender: false` on the later ones.
- GSAP `keyframes` default to `power1.inOut` per segment (a stop at every keyframe). Set `easeEach: 'none'` and put one ease on the tween for continuous velocity.
- `yoyo` reverses the ease and reads as a rewind; GSAP 3.15 `easeReverse` is path-dependent: avoid it in render timelines.
- Physics2D with friction replays at 30 steps/s (deterministic but quantized); Inertia needs an explicit `velocity`.
- GSAP 3.15 ships all plugins on npm (SplitText, MorphSVG, DrawSVG, MotionPath, Flip, CustomEase, CustomBounce, CustomWiggle, Physics2D, Inertia). Its license is free but bans no-code animation builders.

## Rendering-quality rules inside the page

- Animate `transform` and `opacity`. Layout properties (`top`, `left`, `width`, `height`, `margin`) snap to whole pixels and stair-step.
- Slow-moving text: give it its own composited layer (`will-change: transform`) so it moves on subpixels. Scaled-up text: remove `will-change` during the scale (it rasters once at 1×) or render with `--scale 2`.
- Thin lines and fine patterns in motion shimmer: strokes ≥ 1.5-2 px at output size, no high-contrast periodic detail under 4 px while it moves, or `--scale 2`.
- A two-sided crossfade dips to 75% coverage at the midpoint: fade only the incoming layer, or use `mix-blend-mode: plus-lighter` inside `isolation: isolate`.
- `opacity < 1`, `filter`, `clip-path`, `mask-image`, `mix-blend-mode`, `isolation`, or non-visible `overflow` on a `preserve-3d` parent flattens the 3D scene.
- three.js r186 ships no minified builds: use an import map to `node_modules/three/build/three.module.js` and `examples/jsm`. pmndrs postprocessing allows one convolution effect per `EffectPass`.

## Checks before rendering

1. `render.mjs index.html --analyze` reports no `nondeterminism`, the energy sparkline matches the declared plan, and every other finding is fixed or intended (`qa.md`).
2. The final-quality render reports a determinism verdict of `identical` or `raster-noise`. `order-dependent` means some state depends on seek history: find it before rendering finals.
