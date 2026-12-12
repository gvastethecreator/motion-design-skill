# Craft: designing impact and energy

Use sections 1–6 for direction and section 7 for critique. Pace tokens (`pace-profiles.md`) set how a single move behaves.

## 1. The frame comes first

Motion amplifies design. A weak still makes weak motion, so every key pose must work as a still before it moves.

- **One focal point per frame.** Squint at the still: the hero should be the first and only thing you see. If two things compete, shrink, dim, or delay one.
- **Scale contrast ≥ 3:1** between the hero and the supporting type. Timid 1.5:1 hierarchies read as slides.
- **Depth** can come from a background, a content plane and a foreground accent. Use overlap, scale and contact shadows first. Keep the background still behind reading, dense data and precise comparisons.
- **Negative space 30-50%** of the frame in calm passages. Dense frames belong only to peaks.
- **Type for video** at 1920×1080: hero 120-400 px, support ≥ 40 px, nothing under 28 px. For vertical 1080×1920 add about 20%. Use at most two families, contrast by weight and scale more than by family, and tighten tracking on large display sizes (-0.03 to -0.06 em).
- **Color**: one accent at ≤ 10% of the area does more than five colors. Dark backgrounds need lifted blacks or grain, or gradients band in 8-bit delivery.
- **Composition**: put heroes on thirds or a strong axis. Dead-center everything only when the piece is about symmetry. Leave the platform's safe areas clear (`direction.md`).

Done when each beat's landing pose passes the squint test as a still.

## 2. The energy arc

Energy reads only through contrast. A piece at constant intensity feels flat at any speed. Plan intensity over time before you plan moves.

Give each section a profile from `pace-profiles.md`. Their rough energy ranks are subtle and dreamy 1, elegant and organic 2, smooth, mechanical, stepped and cinematic 3, snappy and playful 4, dynamic, glitch and heavy 5, aggressive 6. Then pick a shape:

| Shape | Map | Fits |
|---|---|---|
| Ramp | low → steady build → peak at 70-85% → short landing | trailers, launches, openers |
| Waves | build → hit → breathe → bigger build → biggest hit → land | 30-120 s promos, music pieces |
| Punch | hit in the first second → sustain at a medium level → button → land | social hooks, bumpers, stings |
| Pulse | one level with periodic accents on the bar | loops, VJ, ambient |

Rules that make the arc work:

- **Neighbors differ.** Where a section changes, jump at least two ranks, or the change is not felt.
- **The calm before the hit.** The 0.2-0.5 s before the biggest hit is the quietest moment nearby: clear the frame, hold, contract, or drop the sound out. A hit after a busy approach registers as more noise.
- **One peak** for a narrative arc. For a pulse, repeat the accent at a consistent phase and review at least two cycles.
- **Breathe every 3-6 s** in high-energy pieces. Sustained aggressive motion numbs after about 3 s.
- **Land.** End on a still pose held ≥ 1.5-2 s (a moving hold of 1-3% drift is fine). Never end mid-move unless it is a loop.

Declare the plan in the scene with `plan([{ name, at, profile }])` from `motion.js`. `render.mjs --analyze` prints a per-second energy sparkline and each section's measured level. It reports `flat-energy` when the seconds barely differ and `energy-mismatch` when a section planned two or more ranks higher measures lower. The numbers are relative and blind to canvas content: confirm with stills.

Done when the plan is declared, the sparkline has the planned shape, and no energy finding is unexplained.

## 3. Anatomy of a hit

A hit is a designed event in five phases, and it reads only when several channels land on the same frame.

1. **Anticipation** (6-20 frames at 60 fps): a counter-move of 5-15% of the travel, a contraction, a riser, or a near-empty frame.
2. **Approach**: accelerating (`expo.in`, `power3/4.in`). Easing out into an impact looks floaty.
3. **Contact frame**. Align the chosen accents (scale punch 3-8%, squash, shake, a 2-3 frame color accent) with the sharp transient. Keep the visual contact on the beat frame or one frame earlier (`audio.md`).
4. **Hit-stop**: freeze the scene 2-6 frames while the camera keeps shaking (`timeWarp(hitStop([{ at, hold }]))`).
5. **Reaction and settle**: shake decays over 0.3-0.5 s, debris or particles leave 2-4 frames after contact, the object rebounds once (`back.out`), then holds.

Size the stack to the hit:

| Hit | Trauma | Channels |
|---|---|---|
| Tick (beat accent) | 0.1-0.2 | punch or shake only; no flash |
| Medium (word slam, cut) | 0.3-0.5 | punch, shake, squash, sound |
| Big (the peak, logo slam) | 0.6-0.8 | everything, plus flash and hit-stop |

Spend big hits sparingly: about one per 4-8 s, with ticks on the beats between. When every beat is a big hit, none of them are. A big hit is also where flash risk concentrates: screen it with both areas (`qa.md`).

In code: `slam()` returns the contact time, and `impacts({ camera, flash }).hit(contact, amount)` lands shake, punch, and flash on that frame. Flashes are spaced automatically to ≤ 3 per second. `--analyze` reports `soft-hit` when a hit of trauma ≥ 0.3 does not stand at least 3× above the half second before it. Shake findings inside a declared hit window are counted as intended, not as jank.

## 4. Choreography

- **One hero per beat.** Supporting elements move less (shorter travel, smaller scale change, lower contrast) and later (2-6 frames after the hero).
- **Separate independent arrivals.** Offset them by 2-4 frames and keep the whole cascade ≤ 0.3-0.5 s. Move dependent parts such as labels and marks together. Order arrivals by reading direction or outward from the hero.
- **Lead and follow.** A container moves first and its content follows 2-4 frames later with overlap. Secondary parts (shadows, labels, particles) drag and settle after the main body.
- **Vary durations inside a section** (for example 0.3 / 0.6 / 1.2 s). Uniform durations are the most common tell of template motion.
- **Shared vectors.** Elements entering in one section share a direction; exits continue the entry vector or reverse it on purpose. Screen direction carries across cuts.
- **Weight and path.** For organic motion, shift weight onto the support before lifting, lead with the mass and let loose parts follow an arc. Scrub the support point for sliding. Constrained UI and mechanical tracks usually travel straight.
- **At most three independent motions** at once. Everything else holds still or moves as one group.
- **Moving holds.** A 1-3% push or drift (`push()`) can continue behind stationary text. Lock the camera for precise comparisons.
- **Exits are faster than entrances** and accelerate away (`leave()`). Dissolving everything in place is the second most common tell.

## 5. Transitions as handoffs

Every cut hands something from shot A to shot B. Choose the handoff before the effect:

| Handoff | Shot A ends with | Shot B starts with | Effects |
|---|---|---|---|
| Motion | a velocity vector | the same vector | whip, push, cut on action |
| Shape | a shape in a position | a matching shape in that position | match cut, morph |
| Scale | a punch into a detail | the detail as the new world | zoom-through, iris |
| Mask | an element growing to fill the frame | the new scene inside it | shape wipe, type mask |
| Color or light | a dominant color or a flash | the same color or brightness | dip, flash cut, color wipe |

- Cut at the velocity peak and hide the join under blur, a flash, or a full-frame element.
- Match transitions to energy: calm sections use dissolves, pushes, and masks; dynamic sections use whips, zoom-throughs, and match cuts; aggressive sections use smash cuts, flash cuts, and glitch.
- Use one signature transition and repeat it 2-3 times, with at most one other type per section. A different transition at every cut reads as a template demo.
- Transition time counts inside the beat's duration.

`whip()` keeps the speed equal across the cut; render it with `--blur 64`.

## 6. Tells of amateur motion

| Tell | Fix |
|---|---|
| Everything fades in place | masked reveals, travel with `expo.out`, scale from 0.9-1.1 |
| All moves the same length | vary durations; give the hero the longest landing |
| Everything starts on one frame | 2-4 frame offsets, lead and follow |
| Linear or CSS `ease` moves | one designed curve per move (`timing-easing.md`) |
| No holds; text moves while read | `readTime()` holds, then exit |
| Constant intensity | energy arc with breathers and one peak |
| Hits with one channel | stack 3+ channels on the contact frame |
| Subject floats above the ground | anchor the contact point and match the shadow to weight and light |
| Five transitions in 20 s | one signature handoff, repeated |
| Ends on the last move | land and hold ≥ 1.5-2 s |
| Small, timid type | ≥ 3:1 scale contrast, hero type 120+ px |
| Effects on body copy | glitch, shake, and blur only on display type and transitions |

## 7. Critique loop

Review playback when available and support it with stills and measurements. Commands below use the HTML starter. Use equivalent evidence from the existing engine or supplied footage. For a review, report defects and missing measurements without changing the piece. For new production, revise at least once before presenting.

1. `render.mjs index.html --analyze`: compare the energy sparkline with the plan and account for each finding.
2. Stills (`--stills`) of the first frame, every beat's landing pose, every transition midpoint, each hit's contact frame plus 2, and the last frame. Tile them into one sheet: `ffmpeg -f concat -i list.txt -vf "scale=640:-1,tile=5x2:padding=4" -frames:v 1 sheet.png`, with `list.txt` holding `file 'frame-00030.png'` lines.
3. Motion-trail stills: `--stills <frames> --blur 64 --shutter 720` exposes two frames of motion in one image, which shows arcs, spacing, overlap, and whether the group moves as a cascade or a block.
4. Score each beat 1-5 on focal clarity, scale contrast, energy against the plan, readability and handoff into the next beat. Flag anything under 4. Identify the first failing frame, change its cause and re-render the affected range including both joins (`--frames a:b`). Compare the same frames and replay at 1×. Record what changed and the remaining defect, if any.
5. For video delivery, confirm timing with a draft (`--quality draft`) before final settings (`render.md`).

Report observed issues, changes made and any gaps in real-time playback, listening or destination-device review.
