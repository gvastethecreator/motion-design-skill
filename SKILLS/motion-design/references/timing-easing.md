# Timing, easing, springs, and physical motion

Read when choosing curves, converting between tools, fixing motion that feels robotic, floaty, or janky, or building physical motion (springs, bounces, impacts, shake, camera moves).

## Frames

| fps | 1 f | 2 f | 3 f | 4 f | 6 f | 8 f | 12 f |
|---|---|---|---|---|---|---|---|
| 24 | 41.7 ms | 83.3 | 125 | 166.7 | 250 | 333 | 500 |
| 30 | 33.3 | 66.7 | 100 | 133.3 | 200 | 266.7 | 400 |
| 60 | 16.7 | 33.3 | 50 | 66.7 | 100 | 133.3 | 200 |

Author cuts, beats, and holds in integer frames (`f(n)` in `motion.js`). Timing is how many frames an action takes; spacing is how far it moves between frames. Duration sets timing; the ease sets spacing.

## Ease shapes

`t50`/`t90` = share of the duration needed to cover 50%/90% of the distance (out variants). Motion-design curves reach 90% at 0.32-0.42 of the time.

| GSAP | Penner | CSS out | t50 | t90 | Use |
|---|---|---|---|---|---|
| `sine` | sine | (0.61, 1, 0.88, 1) | .34 | .72 | loops, breathing, drift |
| `power1` | quad | (0.5, 1, 0.89, 1) | .29 | .68 | gentle UI (GSAP's default `power1.out`, 0.5 s) |
| `power2` | cubic | (0.33, 1, 0.68, 1) | .21 | .54 | general-purpose |
| `power3` | quart | (0.25, 1, 0.5, 1) | .16 | .44 | designed entrances |
| `power4` | quint | (0.22, 1, 0.36, 1) | .13 | .37 | snappy, decisive |
| `expo` | expo | (0.16, 1, 0.3, 1) | .10 | .33 | the motion-design signature: fast take-off, soft landing |
| `circ` | circ | (0, 0.55, 0.45, 1) | .13 | .56 | abrupt mechanical stops (infinite start speed) |

- GSAP power numbers are one below Penner names (power2 = cubic). CSS `ease-out` (0, 0, 0.58, 1) is weak (t90 .74); CSS `ease` starts slow.
- In: (0.32, 0, 0.67, 0) cubic, (0.7, 0, 0.84, 0) expo. In-out: (0.65, 0, 0.35, 1) cubic, (0.87, 0, 0.13, 1) expo. Symmetric "aggressive" ease (80% influence): (0.8, 0, 0.2, 1).
- Material 3 emphasized (no cubic-bezier exists): `linear(0 0%, 0.008 3.2%, 0.033 6.2%, 0.073 9%, 0.127 11.4%, 0.193 13.3%, 0.271 15%, 0.348 16.1%, 0.478 17.5%, 0.545 18.3%, 0.607 19.4%, 0.661 20.6%, 0.717 22.4%, 0.765 24.6%, 0.808 27.3%, 0.845 30.4%, 0.883 35.1%, 0.916 40.6%, 0.942 47.2%, 0.963 55%, 0.991 74.4%, 1 100%)`. Decelerate (0.05, 0.7, 0.1, 1); accelerate (0.3, 0, 0.8, 0.15).
- After Effects influence → CSS for zero-speed keys: influence a out and b in give `cubic-bezier(a, 0, 1 - b, 1)`. Easy Ease (33.33%) = (0.333, 0, 0.667, 1). The mograph signature is outgoing influence 0-15% and incoming 70-100%.
- Exponential zooms: linear scale looks like it accelerates; use `ease: 'expoScale(1, k)'` (GSAP ExpoScaleEase) for scale ranges above ~1.5×.

## After Effects diagnosis

- Check the motion path for where the object goes, the Speed Graph for acceleration along that path and the Value Graph for the size and direction of an overshoot. Inspect individual axes when needed. Changing timing cannot straighten a curved path.
- If identical Position keys drift apart and return, inspect spatial Auto Bezier. Set both keys to spatial Linear or use Hold on the earlier key for a true stop. Scrub through the hold and both joins. See [Adobe interpolation](https://helpx.adobe.com/after-effects/desktop/animate-in-after-effects/animation-keyframes/keyframe-interpolation.html).
- For inertial follow-through, sample `velocityAtTime(key(n).time - thisComp.frameDuration / 10)` immediately before the contact key. A fully eased landing has little incoming velocity to transfer. For a delayed follower, sample the leader's `valueAtTime(time - 0.12)` in a common coordinate space. Apply `posterizeTime(12)` to individual stepped properties while the camera stays continuous. See [Adobe expressions](https://helpx.adobe.com/after-effects/desktop/work-with-expressions/expression-language-reference/expression-language-reference.html).

## Velocity continuity

The commonest amateur tell is a stop at every keyframe. These all stop per segment by default: CSS `@keyframes` (the timing function applies per interval), GSAP `keyframes` (`power1.inOut` per segment), After Effects Easy Ease on middle keys. Fix: one ease over the whole move (GSAP `easeEach: 'none'` plus a tween ease; WAAPI effect-level `easing` with linear keyframes), continuous paths, or springs that inherit velocity.

Chained tweens on one element must match speed at the join: an ease-out followed by an ease-in is a planned stop; anything else is a pop. `render.mjs --analyze` flags joins as `velocity-step`, dead stops as `hard-stop`, and on-screen moves that start at full speed as `jolt-start`.

Ease tails: a power ease-out spends this much of its time moving under 0.5 px/frame for a 400 px, 1 s move at 60 fps: quad 4%, cubic 16%, quint 35%, expo 35%. A long quint/expo tail reads as a stall on text; shorten the duration, lower the power, or end the tween once less than 0.5 px remains.

## Springs

For a unit step from rest with mass 1, stiffness k and damping c, ω₀ = √k and ζ = c / (2√k). For 0 < ζ < 1, peak overshoot as a fraction of travel is exp(−ζπ / √(1−ζ²)) and ±2% settling time is roughly 4 / (ζω₀). At critical damping (ζ = 1) allow 5.83/ω₀. At ζ ≥ 1 there is no overshoot from rest. A flick with incoming velocity needs a separate check.

| ζ | 0.3 | 0.4 | 0.5 | 0.6 | 0.7 | 0.8 | 0.9 | 1 |
|---|---|---|---|---|---|---|---|---|
| Overshoot | 37.2% | 25.4% | 16.3% | 9.5% | 4.6% | 1.5% | 0.15% | 0 |

- `spring(t, {stiffness, damping, velocity})` in `motion.js` is the closed form; `springEase(config)` returns a GSAP ease plus its duration; `springSettle(config)` returns seconds to ±0.1%. Retarget by summing step responses from each change time (superposition), never by stepping state.
- For [duration and bounce conversion](https://www.kvin.me/posts/effortless-ui-spring-animations) use perceptual duration D > 0 in seconds and −1 < b < 1. Set ω₀ = 2π/D, k = ω₀², ζ = 1 − b for b ≥ 0 or 1/(1 + b) for b < 0, then c = 2ζω₀. At D = 0.35, b = 0.15 gives k ≈ 322.3, c ≈ 30.52 and 0.63% overshoot. At D = 0.50, b = −0.25 gives k ≈ 157.9, c ≈ 33.51 and no overshoot.
- For [Motion](https://motion.dev/docs/react-transitions), check the installed generator before mapping D to `visualDuration` (D / 1.2 where the generator uses that factor). Pick physical parameters or duration controls. Compare time to first arrival, peak excursion and rest. A fixed-duration curve loses gesture velocity.
- Presets: SwiftUI `.smooth` (bounce 0), `.snappy` (0.15, 0.6% overshoot), `.bouncy` (0.3); Material 3 Expressive spatial fast k 800 ζ 0.6, default k 380 ζ 0.8, slow k 200 ζ 0.8; effects (opacity, color) k 3800/1600/800 with ζ 1 and no overshoot.
- Traps: Motion's default x/y transition is an underdamped spring with 12% overshoot (set `bounce: 0` for calm UI). A `linear()` spring bakes one duration and cannot inherit velocity on interruption. Chain UI after the perceptual duration, not the long settling tail.

## Overshoot, anticipation, stagger

| Overshoot | Feel | Source |
|---|---|---|
| < 1% | very slight | SwiftUI snappy |
| 1-2% | subtle polish | M3 expressive default |
| 4-6% | noticeable | SwiftUI bouncy, `back.out(1.25)` |
| ~10% | bouncy | `back.out` default (1.70158), M3 fast spatial |
| 16-25% | cartoony | ζ 0.5, `back.out(3)` |
| 37%+ | rubber | `elastic.out(1, 0.3)` (7 crossings: never for UI exits) |

- `back(s)` overshoot: s 1 → 3.7%, 1.25 → 5.7%, 1.7 → 10%, 2 → 13.2%, 3 → 25%. `elastic(amplitude, period)`: period 0.5 → 20%. `bounce` rebounds 25%, 6.25%, 1.56%.
- Never overshoot opacity or color.
- Anticipation: a counter-move of 5-15% of the travel lasting ⅓-½ of the main action (`back.in`).
- For a filmed list use 1-3 f at 60 fps per item, cascade ≤ 300 ms total. For interactive lists see `web-runtime.md`. Kinetic type takes 1-3 f at 24 fps per letter, 3-6 f per word. Keep dwell (delay × moving items ÷ total duration) ≤ 0.3 when viewers must track items. Use `gsap.utils.distribute` with `from: 'center' | 'edges' | [x, y]` and `grid`. Avoid unseeded `from: 'random'`.

## Stepped motion, impacts, smears

- On twos at 24 fps = 12 drawings/s. At 60 fps output hold 5 frames (12 fps) or another divisor of 60 (30/20/15/12/10 fps = 2/3/4/5/6-frame holds); 24-based steps judder at 60. Quantize the playhead (`stepped(t, 12)`) and keep eased spacing; keep simulations and the camera on ones.
- Hit-stop: freeze 2-6 frames at 60 fps on impact (games use 10-20 ms up to 30 frames). Then camera kick (~6 px opposite the force), shake, debris 2-4 frames later.
- Smears: 1-2 frames stretched along the path at peak speed replace motion blur in stepped looks.
- Squash and stretch keeps area: sx = 1/sy (2D), oriented along velocity; squash on contact, stretch at peak speed. CustomBounce with `squash` pairs a scale tween with the bounce.
- Speed ramps: 100% → 20-40% over 6-12 frames into the hero moment, hold the slow part 0.5-1.5 s, snap back over 4-8 frames. In HTML, remap the time fed to the timeline through an eased function (frames are computed, so slow motion has no interpolation artifacts).

## Camera

| Move | HTML fake | Timing |
|---|---|---|
| Push-in / pull-out | Scale a world group about the focal point with ExpoScale; parallax layers offset ∝ 1/depth | slow 5-15% over 3-8 s; punch-in 10-30% in 6-12 f |
| Crash zoom | Scale 1 → 1.5-3× on `expo.in`, radial or directional blur, landing shake | 3-6 f at 24 fps |
| Whip pan | Translate ≥ 1 screen width with real motion blur; hide the cut at peak blur | 4-8 f at 24 fps |
| Dolly zoom | Keep the subject scale fixed, scale the background the other way | 1-3 s, in-out |
| Rack focus | Cross-animate blur on foreground and background plus 1-2% scale breathing | 12-36 f at 24 fps |
| Dutch angle | Rotate the container; overscan s ≥ cos θ + (W/H)·sin θ (16:9: ×1.29 at 10°, ×1.43 at 15°) | static or slow drift |
| Handheld | Coherent noise ±0.5-1.5% translate, ±0.3-1°, 0.2-1 Hz | continuous |

Shake uses the trauma model: impacts add trauma (big hit +0.5, small +0.1-0.2), trauma decays linearly, displacement = max × trauma² × coherent noise. In 2D shake translation and rotation; in 3D rotation only. Never shake per-frame random values. `shake(t, hits, options)` in `motion.js` implements it, and `impacts()` in `moves.js` stacks it with punch and flash (`craft.md`). Keep full-frame shake ≤ 1% of frame height and ≤ 0.5 s, and offer a no-shake variant for sensitive audiences (`qa.md`).

## Duration and perception anchors

- 100 ms reads as instant; most UI moves take 100-500 ms; exits are shorter than entrances.
- Animated data transitions work best at about 1 s with slow-in/slow-out; staged transitions can take 1.25-2 s.
- Larger travel or area needs more time: duration ≈ t_ref × √(distance / d_ref), clamped.
