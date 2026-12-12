# Motion QA and review

Read before declaring a piece done, when motion feels janky or off, or before delivering aggressive, flashing, or high-motion work. Automated checks catch mechanics; only watching at speed judges the piece. Report both, and say which you could not perform.

## 1. Timeline analysis (before rendering)

`render.mjs index.html --analyze` seeks every frame and measures every element's box, opacity, and clipping. Fix or justify each finding:

| Finding | Meaning | Usual fix |
|---|---|---|
| `nondeterminism` | `Math.random` or clocks ran during seeks | seeded `rand()`, time-derived state |
| `hard-stop` | a visible element stops dead from speed | ease into the stop, or make it a deliberate impact (shake, squash, sound) |
| `jolt-start` | a visible element at rest starts at full speed | in-out ease or anticipation for on-screen moves |
| `velocity-step` | speed jumps mid-motion | one curve over the move; matched tangents at joins; `easeEach: 'none'` |
| `subpixel-creep` | text drifting under 0.2 px/frame for ≥ 0.5 s | shorter tail, lower ease power, settle sooner |
| `fast-text` | visible text faster than the eye can read | only inside a blurred entrance or exit |
| `untracked-speed` | travel over 1/8 of the frame width per frame | render with `--blur`; or slow it |
| `canvas-blind` | a canvas covers over 25% of the stage | motion drawn inside it is not measured; judge it from stills, a draft, and the flash screen |
| `flat-energy` | per-second energy barely varies over ≥ 6 s | rebuild the arc: calm, build, hit, breathe (`craft.md`) |
| `energy-mismatch` | a section planned 2+ ranks higher measures lower | raise that section (shorter moves, more channels) or calm its neighbor |
| `soft-hit` | a declared hit is under 3× the half second before it | quiet the approach, stack more channels on the contact frame |

The report also carries `energy`: a per-second sparkline on a square-root scale and, when the scene declares `plan()`, each section's mean level and share of still frames. Read it against the planned arc before looking at any finding. Jolts and steps inside a declared impact window are counted in `intendedByImpacts` and left out of the findings.

Intended findings are common and need one line of justification, not a fix: contacts in physical bounces (`hard-stop`, `velocity-step`), typing carets and text that grow per keystroke, beat ticks and short rest-to-rest hops, hit-stops, fast text inside a blurred entrance, and `velocity-step`, `untracked-speed`, or `fast-text` inside a blurred whip or crash move. Elements that jump on a fixed 2-8 frame cadence (animation on twos or threes) are listed with `steppedEvery` and not checked for smoothness.

Also check, by reading the scene:

- Reading time: every text event meets `readTime()` (`direction.md`), counted from full legibility.
- Repeating detail (stripes, grids, dots, spokes, stroked type) moves at most ¼ of its period per frame; at ½ it reads frozen or reversed. Rotation limit at 60 fps for N spokes ≈ 5400/N °/s (12 spokes: 450 °/s).
- Full-frame detailed pans stay ≤ width/120 per frame at 60 fps (≤ width/168 at 24 fps); blurred backgrounds may go to width/60.
- Constant-speed crawls and credits move an integer number of px per frame.
- Linked elements (card and shadow, pin and label, mask and content) share one transform or identical timing.

## 2. Frames and stills

- `--stills` at key poses, transition midpoints (object identity through the change), the first frame (already moving, not a black fade unless intended), and the last frame (a held landing, ≥ 2 s for end cards).
- Inspect for clipping, collisions, unreadable contrast, banding and accidental flashes. For vertical cuts, overlay current destination controls and the longest expected captions at delivery size. Check faces, figures and calls to action throughout each move. Name any estimated margins.
- For the full file: `python <skill>/scripts/media.py contact-sheet final.mp4 --output review/contacts-01 --interval 0.5` produces paginated, timestamped sheets with an index that includes the last frame. A complete schedule is not a frame-by-frame review; watch transitions at native speed too.

## 3. The rendered file

- The render report: frame count, fps, holds that match intended holds (unexpected holds are stalls), determinism `identical` or `raster-noise`, no warnings.
- `python <skill>/scripts/media.py verify final.mp4 --composition index.html --expect-audio absent --require-bt709` decodes the whole file and checks frame count, dimensions, fps, duration, tracks, and color tags against the composition. With sound: `--expect-audio present --lufs -16 --peak -1`.
- Constant frame rate is checked on MP4/MOV (Matroska's 1 ms timebase reports false VFR).
- Duplicates in an encode: `ffmpeg -i final.mp4 -an -vf "signalstats,metadata=mode=print:key=lavfi.signalstats.YDIF:file=ydif.txt" -f null -`; YDIF ≈ 0 inside motion means a duplicated frame.
- Encode quality against the PNG master when it matters: libvmaf (distorted input first) with CAMBI for banding; VMAF mean ≥ 95 and CAMBI max < 5. These cannot see timeline defects, which the master already contains.

## 4. Photosensitivity

Treat three flashes in any rolling second as the design ceiling. The local screen counts opposing relative-luminance changes of ≥ 0.1 with a darker state below 0.8, plus a saturated-red proxy (R/(R+G+B) ≥ 0.8). Inspect tight stripes, repeated edges and saturated-red alternation independently. The tool does not model visual angle, red chromaticity change or spatial patterns.

- At 60 fps keep ≥ 21 frames between flash onsets (≥ 9 at 24 fps, ≥ 11 at 30 fps). A hard-cut montage counts too.
- Crash zooms and whip pans over high-contrast type or rings flash too: every edge that sweeps a region alternates it light and dark. Fade the fine detail out early and dip the frame toward black before the fastest frames (the DROP/04 crash zoom went from 49% to 9% of the screen over the limit this way).
- Big type multiplies the risk: around a flash frame, a squash or punch on frame-wide letters sweeps their edges across many cells twice, and large digits that change every frame flicker. The starter demo failed the strict screen with a 2.8× slam and 12% squash (1.56% of the screen with blur) and passed at 2× and 6% (0.87%); `moves.js` defaults to those values and to 4 counter changes per second.
- Prefer a held accent or a slower, lower-contrast change when a sequence fails. Treat area estimates as screening aids. The [WCAG flash criterion](https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html) considers both general and red flash thresholds.
- Screen every aggressive, glitch, strobe or flash-cut piece on the complete file with `python <skill>/scripts/media.py flash final.mp4` (25% area) and again with `--area 0.013` (1.3% proxy). Report the worst area and frame. For compliance, use the independent assessment required by the destination.

## 5. Vestibular comfort

Large-scale zoom, spin, multi-speed parallax, camera shake, and peripheral motion trigger dizziness and nausea, and exported video cannot read `prefers-reduced-motion`.

- Sustained full-frame rotation ≤ 15 °/s; sustained zoom ≤ 1.15× per second; punch-ins ≤ 300 ms and not repeated as a rhythm.
- Parallax ≤ 3 layers with a nearest-to-farthest speed ratio ≤ 2:1 and no counter-moving layers.
- Shake ≤ 1% of frame height, ≤ 0.5 s, decaying.
- When the audience may include sensitive viewers (public sites, education, accessibility-conscious brands), also deliver a reduced variant: fades instead of travel, no zoom, spin, parallax, or shake.

## 6. Perceptual review

1. Play the final file at full speed in a real player, twice: once for the story, once for motion.
2. Step through every transition frame by frame, then play it at 50% speed.
3. Squint test: the hero of each beat is obvious; no two moves fight for attention.
4. Silence test (if there is sound): the picture alone still carries the rhythm; then listen with sound for sync and mix.
5. Watch on the destination size: phone for vertical social, a TV or projector for broadcast and presentations.

Reuse the beat scores, stills and energy report from the critique in `craft.md`. Check intent (every move serves the message), hierarchy (one hero per beat), rhythm and contrast (calm, build, hit, breathe), readability (holds, contrast, safe areas), continuity (velocity, screen direction, object identity), physicality (weight, overshoot only where it belongs) and finish (blur where speed demands it, no banding, clean landing).

State coverage honestly: what was measured, what was looked at, and what still needs a human (listening, creative acceptance, viewing on the destination device).
