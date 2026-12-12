# Presentations and decks

Read for live slides, HTML talks, or a deck adapted to video. Keep the project's presentation framework and workflow.

## Live builds

- The presenter controls the pace: every build waits for a click, except deliberate auto-builds that are part of one idea.
- One build per idea. Animate a bullet only when revealing it later changes the meaning; otherwise show the slide whole.
- Build durations: 300-500 ms for reveals, 500-800 ms for Magic Move continuity, ≤ 1 s for chart changes. Anything longer makes the presenter wait.
- Entrances: a short rise or mask reveal with `power3.out`. Never spin, bounce, or fly text across the slide.
- Keep forward and back navigation exact: going back restores the previous state instantly, without replaying the motion in reverse.
- Numbers people must read never count up during the talk; show the final value.
- Under reduced motion, or when requested, use a static build (instant state changes).

## Continuity (Magic Move)

Carry identity across slides: the same object, word, or chart keeps its place, scale, and color when it continues, and only the changes move.

- HTML: GSAP Flip (`Flip.getState` → change slide → `Flip.from`) or View Transitions with `view-transition-name` per shared element.
- Keynote: Magic Move by object, word, or character; match object names across slides.
- Charts: keep keyed bars or points for filter and sort changes; crossfade unrelated datasets instead of morphing them.
- Code: highlight changed lines and move unchanged lines into place (Shiki Magic Move or the framework's equivalent).

## Deck to video

1. Reuse the approved slides and plan a voice or presenter track with explicit build times. Each build becomes a beat in the beat sheet.
2. Rebuild the sequence on the composition contract (`composition.md`), with builds as timeline positions instead of clicks. A project that already uses another engine stays on it.
3. Render at 30 or 60 fps. Blur and supersampling only when the motion or thin type needs them.
4. Verify the file (`qa.md`) and play it in the destination software or venue.

For handouts, export end-state stills or use the framework's PDF export. Make no extra formats by default.
