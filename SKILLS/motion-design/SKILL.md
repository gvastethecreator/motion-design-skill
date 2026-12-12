---
name: motion-design
description: "Motion design for video, social, presentations, websites, and UI pieces: energy and impact, pacing, easing, choreography, kinetic type, transitions, sound sync, loops, HTML compositions, frame-perfect 60 fps video export, motion QA."
---

# Motion Design

Start with what the viewer should notice, understand or do. Decide who controls the next change.

For a review, report the observed trigger or timestamp, defect and missing evidence without editing or exporting. For a repair, reproduce first and replay the affected range and joins after the fix.

- **Live web or app sequence.** Follow `references/web-runtime.md`. Map each input to feedback, interruption and a reduced-motion state. Deliver working code and browser evidence.
- **Presenter-led deck.** Follow `references/presentations.md`. Check each build forward and back. Use the timed process below for a video adaptation.
- **Timed video, overlay or loop.** Follow the process below. For a mixed brief, share assets and poses, then verify each delivery in its own medium.

Keep the project's existing engine (Remotion, HyperFrames) and working record. Component-level polish, library API questions, product-promo shot recipes, ready-made component selection and detailed character acting principles are separate tasks.

## Directing a timed piece

- **Frame first.** Motion amplifies design: every landing pose must work as a still, with one focal point, strong scale contrast, and depth.
- **Energy is contrast.** Build toward one peak with a quiet approach. For a loop, shape a repeating pulse and match motion across the seam.
- **Hits stack.** Anticipate, accelerate into contact, align the chosen visual accents and sound transient there, then settle.
- **Hero and offsets.** One hero per beat. Supporting elements move less and 2-6 frames later, and durations vary within a section.
- **Hold and land.** Give text reading time and the final pose a beat of stillness unless it must loop.
- **Handoffs.** Every cut passes something on (velocity, shape, scale, mask, color), and screen direction carries across it.
- **One clock.** Seeking a frame in any order must give the same result in preview, analysis and render. Seed randomness and bake stateful simulations.

## Process

- **Review or repair:** Start at step 4 with the available piece. For repairs return to the step that owns the defect. Export only when needed for delivery.
- **New short piece** (≤ 10 s, one destination, no open creative choice): combine steps 1–2 into a three-line contract plus a beat sheet in the project record. Keep steps 4–5.

1. **Fix the delivery contract.** Set one message, audience, destination specs, duration or word budget, sound workflow, real materials and budget. Reuse what the project record already fixes and ask only for decisive gaps.
   - Read `references/direction.md`, and `references/delivery.md` for destination specs.
   - Done when fps, size, duration, destinations, and engine are written in the project record.

2. **Direct the piece.** Pick the genre row, an energy shape, and a profile per section with planned contrast. Write the beat sheet in integer frames: verbatim text, hold from `readTime()`, motion and camera, transition handoff, sound cue, and profile. Snap beats to the music grid when there is music. Check each beat's landing pose against the frame rules.
   - Read `references/craft.md` (always), `references/genres.md`, `references/pace-profiles.md`, and `references/audio.md` when there is sound.
   - For open creative briefs, show 2-3 styleframes (`--stills`) and the beat sheet before full production. Test uncertain timing with the animatic in `references/direction.md`.
   - Done when every second maps to a beat with a profile, a hold and a reason, and the planned peak or loop reads at speed.

3. **Build.** Keep the project's timeline, preview and render commands. For a new HTML render follow `references/composition.md`. Replace the demo in `scene.js`, declare the arc with `plan()` and start with `moves.js`. For generated or mixed footage, use the shot checks in `references/direction.md`.
   - Read `references/techniques.md` or `references/timing-easing.md` for unresolved effects or curves.
   - Done when the piece plays at real speed without console errors (starter: `render.mjs index.html --serve`), the plan is declared and every visual state comes from a timeline, seek hook or declarative CSS.

4. **Critique and prove.** Apply the critique loop in `references/craft.md` and relevant checks in `references/qa.md`. Flag aggressive, glitch or flash-cut pieces for both flash screens on the full final encode.
   - A review can report failures. Production requires the energy curve to match the plan (starter sparkline or equivalent evidence), each beat ≥ 4, timing matching the beat sheet and every finding fixed or justified.

5. **Render and deliver.** Take final settings from the profile (blur, shutter, scale) and the destination (codec, fps, alpha, audio), for example `render.mjs index.html --blur 32 --scale 2 --out renders/final-01.mp4`. Verify the file (`media.py verify`), read the render report and review the encode perceptually.
   - Read `references/render.md`.
   - Done when applicable flash screens pass and the report shows expected frames and holds, no warnings and determinism `identical` or `raster-noise`. State what was not verified (playback at speed, listening, device viewing, creative acceptance).

## Timeline defaults

- Prefer `transform` and `opacity` for HTML motion. Keep velocity continuous through intermediate keys unless a stop is intended.
- Entrances decelerate (`expo.out`, `power3/4.out`), exits accelerate and run 0.4-0.7× as long, on-screen moves use in-out eases, and approaches into an impact accelerate.
- Overshoot only spatial properties, never opacity or color.
- Text does not move while it is read and holds for at least `readTime()`.
- Visual hits land on the beat's frame (`frameAt(t)`) or one frame earlier, never after the sound.
- At most 3 flashes per second (≥ 21 frames apart at 60 fps) and no rapid saturated-red alternation. `impacts()` enforces the spacing for its flashes.
- Render at the delivery frame rate; never convert frame rates after rendering.
- Labels for anything fictional or reconstructed (product screens, data) stay visible in the deliverable.

## Resources

- `references/craft.md`: frame design, energy arcs, anatomy of a hit, choreography, transition handoffs, amateur tells, and the critique loop.
- `references/direction.md`: brief, product proof, beat sheets, reading time, safe areas, animatic, approvals and hybrid shots.
- `references/pace-profiles.md`: the 14 energy profiles and how to stage, combine, and scale them.
- `references/genres.md`: playbooks for social, ads, trailers, launches, logos, music, kinetic type, explainers, data viz, walkthroughs, decks, broadcast, web heroes, games, loops, VJ, and aesthetic modes.
- `references/timing-easing.md`: frames, curves, After Effects graphs, spring conversion, overshoot, stagger, stepped motion, impacts, camera moves, shake.
- `references/techniques.md`: transitions, typography, vector, camera and depth, effects, physical motion, data and UI, loops, audio-reactive; HTML routes and determinism.
- `references/composition.md`: the HTML composition contract, time sources, time warp, determinism rules, GSAP traps.
- `references/render.md`: render.mjs modes, settings per look, review loop, troubleshooting, other engines.
- `references/audio.md`: workflows, beat grid, sound vocabulary and placement, sync tolerances, mixing, loudness targets, captions.
- `references/delivery.md`: frame rates, destination specs, masters, color, alpha, GIF, loops.
- `references/web-runtime.md`: interruptible motion, DTCG tokens, scroll stories, 3D, accessibility and browser performance checks.
- `references/presentations.md`: presenter-paced builds, Magic Move continuity, deck to video.
- `references/qa.md`: analysis and energy findings, stills and contact sheets, file checks, photosensitivity, vestibular comfort, perceptual review.
- `assets/starter/`: composition template (`motion.js` runtime with time warp and `plan()`, `moves.js` tuned moves, `pace.js` tokens, a demo scene of the energy arc, local OFL fonts, `PROJECT.md` record).
- `scripts/render.mjs`: preview server, motion and energy analysis, stills, and video export (Node 22+, Chromium-family browser, ffmpeg); `--help` lists the options.
- `scripts/media.py`: probe, contact sheets, audio preparation and loudness finalization, file verification, flash pre-screen (Python 3.11+, ffmpeg); `<op> --help` for each.
