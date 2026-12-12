# Realtime web and app motion

Read for page-level motion, scroll stories and hero sections. Keep the project's engine, version pins and supported browsers.

## Decide what moves

1. Name the visitor's action and what changes. Keep motion that orients the visitor, confirms input or connects two states of the same object. For an editorial reveal, name what the viewer learns. Cut decoration from frequent actions first.
2. For each change identify the trigger, visible response, settled state and what happens on reversal, cancellation and reduced motion. Keep focus, selection and hit targets consistent with the actual state. An interrupted animation may never fire its completion event.
3. Drag and scrub follow input directly. On release, retarget from the current pose and carry gesture velocity into the spring when supported. For timed reveals, use the choreography in `craft.md` within the reveal. Keep controls available throughout.

Example — expanding a search result keeps its title in view as the detail opens. A second activation halfway through closes from the current pose. Under reduced motion, show the same title, detail and expanded state immediately. Test open → close → open rapidly and verify the final focus and content.

## Choose the mechanism

| Need | Default |
|---|---|
| State changes (hover, open, select) | CSS transitions or the project's UI animation library |
| Sequenced reveals, SVG, split text | a GSAP timeline (or the installed equivalent) |
| Scroll-linked progress | CSS scroll-driven animations behind `@supports (animation-timeline: view())`, with GSAP ScrollTrigger or a static layout as the fallback; check the support table on [MDN](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/animation-timeline) for the target browsers |
| Pinned scroll stories | Direct scroll progress for precise tracking. Reserve ScrollTrigger `scrub: 0.5-1` smoothing for decorative follow-through. |
| Shared-element page changes | View Transitions or the framework's built-in path; test interruption and back navigation |
| Interactive illustration | Use the installed state machine for branching inputs (e.g. Rive), a seekable clip for fixed sequences. Check cancellation and the reduced state in the actual player. |
| 10⁴+ particles, shaders, 3D | Canvas or the project's GPU renderer, paused when off-screen |

## Timing on the web

- Use the project's interaction tokens first. Starting points in their absence: micro feedback 120-200 ms, component state 200-300 ms, panels and page changes 300-500 ms. Try exits 20-30% shorter than entrances. Repeated input gets immediate feedback.
- For lists, stagger only the first visible group. With `n > 1` staggered items, set the gap to `min(50, 200 / (n - 1))` ms. The last start stays within 200 ms. Leave other rows usable immediately.
- Hero reveals can take 0.6-1.2 s with a ≤ 0.5 s cascade. Use `pace.js` profiles for story moments, scaled down for small elements (`pace(name, 0.6)`).
- Live loops use elapsed time from the `requestAnimationFrame` timestamp, never a fixed step per callback: refresh rates run from 60 to 144 Hz and background tabs throttle.

## Token handoff

When exchanging [DTCG 2025.10](https://www.designtokens.org/tr/2025.10/format/) tokens, extend the project's source of truth. This panel entrance references typed durations and a curve inside a semantic transition.

```json
{
  "motion": {
    "base": { "$type": "duration", "$value": { "value": 220, "unit": "ms" } },
    "none": { "$type": "duration", "$value": { "value": 0, "unit": "ms" } },
    "decelerate": { "$type": "cubicBezier", "$value": [0, 0, 0.2, 1] },
    "panelEnter": {
      "$type": "transition",
      "$value": {
        "duration": "{motion.base}",
        "delay": "{motion.none}",
        "timingFunction": "{motion.decelerate}"
      }
    }
  }
}
```

Resolve aliases through the project pipeline. Check the rendered transition against the source (220 ms = 0.22 s, zero delay, same four control coordinates). Specify the property, poses and reduced behavior at the consumer. A Bézier token cannot carry release velocity.

## Rendering cost

- Animate `transform` and `opacity`. Animate a shadow by fading a pseudo-element that holds it. Large `filter: blur()` and `backdrop-filter` areas are expensive; switch between pre-blurred layers instead.
- Add `will-change` only to elements that are about to animate, and remove it afterwards. Every promoted layer costs memory.
- Scroll handlers never write layout. Read once, write in `requestAnimationFrame`, or use ScrollTrigger or CSS timelines.
- For an immersive hero, make the first useful action and text available in the DOM while the scene loads. Defer heavy textures, cap render resolution on measured slow devices and check the actual shader path on the weakest target. Test with the canvas unavailable. Keep the page navigable.

## Accessibility

- Under `prefers-reduced-motion: reduce`, replace nonessential travel, zoom, parallax and shake with a short fade or an instant state change. Apply this to CSS, timelines, canvas and embedded players. Handle changes mid-sequence with `matchMedia(...).addEventListener('change', ...)` or GSAP `matchMedia()`. Release pins and restore the current content and focus. See [WCAG 2.3.3, AAA](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html).
- For nonessential automatic movement alongside other content lasting over 5 s, provide pause, stop or hide. Count the entire run of a repeating loop. Automatic updates alongside content need equivalent controls or adjustable frequency even below 5 s unless essential. See [WCAG 2.2.2, A](https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html).
- Keep to ≤ 3 flashes in any rolling second in every mode. Check the combined page, including video and overlays (`qa.md`).
- Content stays readable and reachable when JavaScript fails or animations never run: start from the final layout and animate *from* offsets.

## Scroll stories

- No scroll-jacking: scroll speed stays the user's. Pin each scene for at most 2-3 viewport heights.
- One idea per pinned scene; text holds still while it is read.
- Test touch, keyboard, reversal and resizing in the middle of a pin. After release, the next section must be reachable in both motion modes.

## Web Vitals

- Transforms do not cause layout shift. Animating `top`, `height`, or `margin` does.
- A hero that starts at `opacity: 0` can delay Largest Contentful Paint. Start the LCP element visible and animate its transform, or keep its fade under 300 ms.
- Animations should not block input: Interaction to Next Paint suffers when a click starts heavy main-thread work.

## Video backgrounds

Use `muted playsinline autoplay loop` with a poster image and `preload="metadata"`, add a visible pause button, and show the poster under reduced motion. Test autoplay on iOS Safari and in low-power mode. Encode per `delivery.md`.

## Browser acceptance

- Replay the actual path at speed. Interrupt it halfway, repeat it, navigate back and change the motion preference while active. Check the final content, focus, scroll position and pause controls. Capture the transition midpoint as well as the resting states.
- Record the browser, device, refresh rate and path. Inspect the frame track for drops at the target cadence (16.7 ms at 60 Hz, 8.3 ms at 120 Hz). Stress the affected path at 4× CPU throttling where available and label it separately. Aim for no dropped or long frames.
- Check [long animation frames](https://developer.mozilla.org/en-US/docs/Web/API/Performance_API/Long_animation_frame_timing) where supported. They flag delays over 50 ms, so zero entries can still hide missed frames. Report drops, long frames, fixes, and any untested target or unavailable measurement.

For a video adaptation, map inputs to explicit cue times and use the composition contract (`composition.md`).
