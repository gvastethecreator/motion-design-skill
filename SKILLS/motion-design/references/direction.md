# Direction: brief, structure, and review

Read for a new piece, a changed creative direction, or when a piece feels flat, rushed, or confusing.

## Delivery contract

Settle these before designing; reuse anything the project record already fixes, and ask only for the decisive gaps.

- Objective, audience, single message, and the action or feeling at the end.
- Medium: rendered video, realtime web or app motion, presentation, or overlay for an editor.
- Destinations: each one fixes fps, size and aspect, duration limits, safe zones, codec, and loudness (`delivery.md`).
- Duration or word budget, language, captions, sound (music-first, voice-first, or picture-first; `audio.md`).
- Verified facts and real materials: product footage, screenshots, logos, fonts and their licenses. A reconstructed or fictional interface is labeled as such.
- Budget for paid generation (zero unless the user sets one) and any locked decisions.

## Product demonstrations

For a launch or feature film, identify the behavior the product must demonstrate before choosing decorative moves. Check whether the same sequence would make an identical claim about a simpler product; if so, show the missing mechanism or narrow the claim. Carry a meaningful product object between shots when that helps the viewer follow the change, including when the film is muted.

Review the states between key poses as well as the endpoints. Labels, units, totals, sorting and ownership must agree with the depicted action throughout the transition. Use real components or approved source material when available, keep reconstructions labelled, and inspect at the intended delivery size. A technically clean render does not prove the demonstrated behavior is true.

For a software launch, open on the unresolved task or the decisive action. Give an invisible process a visible object. Trace its route only if the route matters. Isolate the relevant controls, then show one verified result with units before the closing brand or call to action.

Example — to demonstrate duplicate detection, show two records with the same address. Highlight the match, retain both source names through review and show the surviving fields after confirmation. A falling row count alone could also mean deletion. Watch muted and check that the difference is clear.

Adapted as review criteria from [Cinetic](https://github.com/Leonxlnx/cinetic/blob/ecfa6605de1adb9345ce937724810dc32267d068/skills/cinetic/SKILL.md). Keep the existing engine and brand; this does not import its technique lottery, fixed quotas, mandatory sound bank or new tracking files.

## Pace is structure

Pace = shot length × motion inside the shot × hold length. Keep one idea per shot, one hero mover per beat, and contrast between passages. When cuts get faster than about 1.5 s, keep the focal point in the central third and in the same place across cuts, and reduce motion inside each shot.

Cut priority when goals conflict (Murch): emotion, then story, then rhythm, then eye-trace, then screen direction, then 3D continuity. End a shot when its idea has registered (text read, action complete, reveal seen), not when its motion stops. Put transitions on the velocity peak of a move (cut on action), and carry screen direction across cuts.

## Beat sheets (60 fps frames in brackets)

| Length | Shape |
|---|---|
| 6 s [360] | 0-1 s: one striking visual already moving on frame 1 (no fade from black). 1-4 s: the single idea, 1-3 cuts. 4-6 s: brand or line held ≈ 2 s. |
| 15 s [900] | 0-3 s hook plus proposition; 3-11 s two proof beats at 1-2 s per shot; 11-15 s payoff, then brand or call to action held ≥ 2 s. Voice ≤ 35-40 words. |
| 30 s [1800] | 0-3 hook; 3-8 setup; 8-22 build with 2-3 escalating beats and one short breather; 22-26 payoff; 26-30 end card held 3-4 s. Voice 70-80 words. |
| 60 s [3600] | 0-3 hook; 3-10 setup; 10-25 first wave; 25-35 breather; 35-50 second, fastest wave; 50-55 payoff; 55-60 end card. Voice 140-160 words. |
| Explainer 60-120 s | 0-5 s hook question; 5-20 problem; 20-70 mechanism, one metaphor per idea, a new visual every 3-6 s; 70-100 payoff; last 5-10 s call to action. Voice-first. |
| Trailer or opener 2-3 min | Cold open plus premise in the first 30 s; act 1 at 2-4 s per shot; act 2 escalates in waves toward ~1 s; act 3 montage at peak density, then a "button" beat; title held ≥ 2 s. |
| Loop | Length = a whole number of bars when music exists; the last frame flows into the first (position, velocity, phase); no one-time events in the final 0.5 s. |

Write the beat sheet in the project record with integer frames: beat id, start frame, duration, on-screen text verbatim, motion and camera, transition, sound cue, pace profile.

## Reading time

| Rule | Value |
|---|---|
| Subtitle-grade minimum | max(0.83 s, chars ÷ 20 cps adults or 17 cps children, 0.33 s × words) |
| Standalone titles (read twice) | max(1.5 s, 0.5 s + words ÷ 2) |
| Lower thirds | ≥ 3-6 s |
| Sustained kinetic type | ≤ 3 words/s, bursts ≤ 4 words/s for one line |
| One word at a time | punches and hooks only; each word ≥ 250-333 ms |
| Line length | ≤ 42 characters, ≤ 2 lines |

Count holds from the frame the last word becomes legible; entrance time does not count. Text does not move while it must be read: entrances ≤ 0.3-0.5 s, then still until the exit. `readTime(text, {cps, twice})` in `motion.js` computes the hold.

## Safe areas

- Broadcast and TV apps (EBU R95): action-safe 93%, graphics-safe 90%. At 1920×1080 graphics-safe is a 96 px × 54 px margin.
- Vertical 1080×1920 for TikTok, Reels, and Shorts together: keep text and faces inside x 122-838, y 288-1213 (platform interface covers the rest; overlays vary with caption length). Meta's own guide: avoid the top 14%, bottom 35%, and 6% per side.
- LED walls and projection: design at the native pixel map, with heavier weights and no 1 px lines.

## Pipeline and approval

1. When the brief allows choice, compare 2-3 directions. Extract a behavior from each reference (what leads, what follows, where the eye lands). Try it on two different beats with the project's own assets. Choose one before boards.
2. Styleframes: 3-5 still HTML frames at final resolution inside the safe areas (`render.mjs --stills`).
3. Boards: one panel per beat with timing in frames, text, motion, and sound notes.
4. Play a rough cut of the boards at final length with real or temporary audio and beat markers (`--quality draft`). Watch at 1× without narration, then with it. If the claim, reading hold or contact misses its cue, recut the boards before polishing the shot.
5. One hero moment taken to final quality as a motion test.
6. Full build, then review and delivery (`qa.md`).

Show the user a concrete direction (frames, animatic, and the pace profile per section) before full production when the brief leaves creative choice open; otherwise proceed and present the result. Reuse an approved direction; ask again only for a material change. Use references to identify a grammar, never to copy footage, scripts, music, or a creator's signature style.

For data and part/whole explanations, keep object identity through transformations and check the midpoint frames, not just the ends: crossing paths can hide the relationship even when the final layout is correct.

## Generated and mixed footage

- Lock copy, logos, data, product states and timing in editable layers. Give each replaceable shot an in/out frame, subject, camera direction, reference pose and continuity constraints. Keep the accepted source, generation settings and rights with its entry in the existing asset record.
- Check the first, middle and last frames against the neighboring shots. Reject identity drift, invented UI or changes to the demonstrated action. Replace only the failed shot. Match scale, contact shadows, grain, grade and room tone across the cut, then play through both joins.
