# Pace profiles

Read when choosing the energy of a piece or a section, or when a request names a feel (subtle, smooth, fluid, elegant, snappy, dynamic, fast, aggressive, playful, cinematic, technical, organic, glitchy, hand-made, dreamy, heavy). Exact durations, eases, overshoot, stagger, holds, shutter, and blur live in `assets/starter/pace.js`; use `pace(name, scale)` in scenes. This file says what each profile means and how to stage it; `craft.md` says how profiles combine into an energy arc.

## How pace works

Energy is the relation between shot length, movement, and holds, and it reads only through contrast between passages. The ranges below are house defaults: start from them and tune by eye against the brief. Six controls stage energy:

1. Move duration (shorter = more energy).
2. Start velocity: expo/circ out curves leave fast and land soft; in-out curves feel controlled.
3. Overshoot on spatial properties (never on opacity or color).
4. Hold length after a landing.
5. Cut or beat rate.
6. Shutter angle and blur (more smear = more speed).

Push one or two controls per section rather than all six: a section that is shorter, faster, more overshot, and more blurred all at once has nowhere left to escalate.

## Profiles

| Profile | Perception | Holds | Cut / beat | Camera | Fits | Breaks it |
|---|---|---|---|---|---|---|
| subtle | informative, nothing performs | ≥ 1.5-3 s | scenes ≥ 4-6 s; 60-90 BPM | locked, ≤ 2% drift | product UI, dashboards, corporate, real estate | bounce, travel > 10% of frame, long cascades |
| smooth | continuous, velocity-matched | moving holds (1-3% drift) | match cuts, overlaps; 90-110 BPM | continuous eased dolly or pan | brand reels, onboarding, tours, explainers | segments that stop at every keyframe |
| elegant | slow, restrained, soft landings | 2-4 s, reading time ×1.5 | dissolves 0.5-1 s; 60-90 BPM | push-in 2-5% per shot, rack focus | luxury, fashion, premium reveals | bounce, shake, fast stagger, > 3 movers |
| snappy | decisive, instant, short tail | 0.5-1.5 s | cut every 1-2 beats at 110-128 BPM | 6-10 frame zoom-ins, whip pans | SaaS promos, feature callouts | tails > 400 ms, wobble, slow fades |
| dynamic | layered moves, strong speed contrast | 0.5-1.5 s (enough to read) | 1-2 beats at 120-140 BPM | constant push, parallax, 2-8° rolls | sports, events, social ads, launches | uniform speeds, no readable holds |
| aggressive | slams, impacts, freezes, shake | micro-holds 4-8 f, freezes 2-6 f; text still gets reading time | every beat or half beat at 140-174 BPM | trauma shake, crash zooms, whip pans, Dutch 10-20° with overscan | hype trailers, highlights, gaming, drops | shake everything, strobing, unreadable type |
| playful | elastic, squash and stretch | idle wiggles 0.5-1 s | on beat, 100-130 BPM | bouncy zooms, ±3-5° tilts | kids, games, mascots, consumer apps | overshoot on exits, opacity, or color |
| cinematic | weight, scale, depth, slow reveals | titles 2-4 s | shots of seconds building to sub-second at the climax | dolly or crane, ≥ 3 parallax layers, flares | trailers, title sequences, openers | UI-speed eases, bounce, crisp 60 fps with no blur |
| mechanical | constant speed, exact stops, grid | exact, quantized | on the grid (BPM with whole frames per beat) | locked-off, orthographic, constant tracks | HUDs, technical explainers, infographics | organic wobble, uneven timing |
| organic | deformation, follow-through, never still | never fully still | morphs, dissolves; 80-110 BPM | floating noise at 0.1-0.3 Hz | wellness, nature, blobs, morphing logos | linear motion, hard stops, rigid grids |
| glitch | discontinuous, stuttering, digital | irregular 2-20 f | jump cuts, 1-2 f flash frames within flash limits | pixel jitter, sudden offsets | cyber or tech, music videos, error states | glitching body text, > 3 flashes/s |
| stepped | drawn, held poses, boiling lines | dead holds are fine if lines boil | 12 fps poses inside 60 fps | smooth camera, stepped subjects | indie, editorial, hand-drawn explainers | 24-based steps at 60 fps (judder) |
| dreamy | slow drift, low gravity, soft focus | perpetual moving holds | long dissolves 1-2 s; 60-80 BPM | slow float 0.05-0.2 Hz | ambient loops, meditation, visualizers | sharp stops, fast cuts, high-frequency shake |
| heavy | wind-up, accelerating fall, impact | 6-12 f after impact | cut on impact; half-time 70-100 BPM | impact shake, kick toward the impact, dust | logo slams, product drops | ease-out on falls (floaty), bouncy landings |

Signature moves per profile:

- subtle: fades plus 8-16 px travel, one mover at a time, effects springs (no overshoot).
- smooth: one continuous camera, overlapping action, shared-element morphs, `power2.inOut` on-screen moves.
- elegant: long `expo.out` landings, masked type reveals, slow push-ins, generous negative space, grain and gentle bloom.
- snappy: `power4.out` entrances under 250 ms, quick punch-ins, clean cuts on beats.
- dynamic: `expo` pairs (out to enter, in to leave), parallax depth, kinetic type with scale contrast, whip transitions with real motion blur.
- aggressive: hit-stop freezes, crash zooms, smash cuts, impact frames, trauma shake, high shutter smears, contrast between near-silence and slam.
- playful: `back.out` overshoot on scale and position, squash and stretch with constant area, secondary wobble, bright shapes.
- cinematic: 24 fps option at 180°, `ExpoScaleEase` zooms, letterbox or wide framing, light sweeps, slow reveals into hard hits.
- mechanical: linear constant-speed tracks, `steps()`, exact 2-frame staggers, integer px/frame crawls.
- organic: noise-driven drift, spring rigs with follow-through, metaball or liquid transitions.
- glitch: seeded block offsets, RGB split, scanline tears in 1-4 frame bursts (`techniques.md`).
- stepped: `stepped(t, 12)` from `motion.js` on subjects, smears instead of blur, line boil on twos.
- dreamy: long overlaps, defocus, glow, 270-360° shutter, loop-safe noise.
- heavy: `back.in` wind-up, `expo.in` fall, hard stop plus shake, a small `back.out(1)` settle.

## Choosing

1. Start from the genre row in `genres.md`, then name one base profile for the piece.
2. Give each section its own level against that base (for example elegant base, dynamic for the reveal, subtle for the end card) so the piece has contrast.
3. Scale for travel: `pace(name, scale)` multiplies every duration field (enter, exit, move, stagger, hold, windup, settle, freeze). Use scale > 1 for long travel or large areas and < 1 for small elements; duration grows about with √(distance) (`timing-easing.md`).
4. Fit the tokens to the music when there is a beat: durations as whole beats or simple fractions (`audio.md`).
5. Record the choice in the beat sheet (section → profile → scale) and declare it with `plan()` so `--analyze` can measure it.

Product interaction tokens come from the project's design system; these profiles are for video, hero, and presentation motion.
