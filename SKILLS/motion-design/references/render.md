# Rendering with render.mjs

Read when previewing, analyzing, rendering stills, or exporting video. `scripts/render.mjs` needs Node 22+, ffmpeg on PATH, and a Chromium-family browser; it has no npm dependencies. Run it with the composition path from any directory; outputs default to `<project>/renders/`.

```text
node <skill>/scripts/render.mjs index.html --serve                      # live preview over http
node <skill>/scripts/render.mjs index.html --analyze                    # motion and energy report, no capture
node <skill>/scripts/render.mjs index.html --stills 0,45,90 --out review/s01 --blur 16
node <skill>/scripts/render.mjs index.html --quality draft --out renders/draft-01.mp4
node <skill>/scripts/render.mjs index.html --blur 32 --scale 2 --out renders/final-01.mp4
node <skill>/scripts/render.mjs index.html --transparent --blur 16 --out renders/overlay.mov
```

`--help` lists every option. Every render writes `<out>.render.json`: composition hash, browser and capture mode, settings, captured samples, holds, determinism verdict, timing, output hash, and warnings. Read the warnings before looking at pixels.

## How it works

Each worker owns one browser page and renders one contiguous range of frames, so raster caches evolve as they would in linear playback. For each frame it seeks the composition (GSAP registry, seek hooks, every Web Animation), captures a PNG, and hands the samples to a worker-thread pool that averages them in linear light (premultiplied alpha), box-downscales supersampled captures, and writes a frame. One final ffmpeg pass encodes the sequence with BT.709 conversion and tags.

- Capture mode `beginframe` (atomic layout, paint, and screenshot per call) runs in `chrome-headless-shell`, found automatically in the Playwright or Puppeteer caches; one browser process per worker. Install it with `npx playwright install chromium-headless-shell` when a render machine lacks it.
- Capture mode `screenshot` runs in installed Chrome or Edge (`--browser`), about three times slower per frame on the reference machine.
- Measured on Windows 11, 1080p60, 4 workers: draft 50+ frames/s; adaptive blur (max 64) ≈ 5.5 frames/s at ≈ 9.5 samples per frame; blur 32 with `--scale 2` ≈ 2 frames/s.

## Choosing settings

| Decision | Default | Change when |
|---|---|---|
| Frame rate | Composition `data-fps`, normally 60 | Destination or look says otherwise (`delivery.md`). Render natively at the delivery rate; never convert afterwards. |
| `--quality` | `final` | `draft` for timing and layout checks: no blur, no supersampling, fast encode. |
| `--blur` (max samples) | 0 (off) | Any fast or energetic motion. 16 for smooth or elegant pieces, 32 for dynamic, 64 for whips, slams, and particles. |
| `--blur-mode` | `adaptive` | `fixed` when motion lives in canvas/WebGL (the DOM travel probe sees 0 there and uses 8 samples), or to force the full sample count on every moving frame. |
| `--shutter` | 180° | Profile token: 90° for UI/text-heavy pieces, 180° general, 270-360° for dreamy or aggressive smears, 0° (no blur, one sample per frame) for stepped or glitch looks. |
| `--blend` | `linear` | `srgb` to match an After Effects 8-bpc reference; linear keeps light streaks bright and physical. |
| `--scale` | 1 | 2 for thin lines, small or slowly scaling text, fine patterns, high-contrast edges in motion. Costs 4× pixels. |
| `--codec` (.mp4) | `h264` | `hevc` or `av1` (10-bit) for gradient-heavy, glow, or dark pieces where 8-bit bands. |
| `--chroma` | 420 | 444 only for controlled playback of thin colored text (not for platforms). |
| `--transparent` | off | ProRes 4444 MOV or VP9 WebM. Check actual playback and source selection in `delivery.md`. |

Adaptive blur measures how far DOM elements travel while the shutter is open and captures just enough samples for steps of about 1.5 px, up to the maximum. Static frames cost one capture.

## Review loop

1. `--analyze` until the energy sparkline matches the declared plan and every finding is fixed or intended.
2. `--stills` at key poses, transition midpoints, and the last frame; read the PNGs.
3. `--quality draft` for timing and rhythm at real speed; play it.
4. Final render with blur and scale; check the report (holds match intended holds, determinism `identical` or `raster-noise`, no warnings).
5. Verify the file and review perceptually (`qa.md`).

`--frames a:b` renders a range for fast iteration on one passage. Do not judge flash risk from a range: on the starter demo, a range around the hit screened 3.65% over the strict limit while the full render screened 1.56%. Screen the full final file.

Run one render at a time. On the reference machine, 8 renders in parallel took 10-20× longer each than alone (orbit: 9 minutes alone, a stall after 15 minutes in a crowd), and one crowded render reported `order-dependent` determinism that did not reproduce alone.

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| `composition never became seekable` | No root attributes, no registered timeline, or `start()` never ran (an asset promise rejected or never settled). Check the preview console. |
| Warning: GSAP animations outside `window.__timelines` | A tween was created with `gsap.to` outside `timeline()`; it plays on wall time. Move it into the timeline. |
| Determinism `order-dependent` | State accumulates across frames, randomness or clocks run during seeks, or media is not seeked. The renderer recaptures once before it reports this. If it does not reproduce in a lone render of the same range, it was a raster difference under load. `raster-noise` is benign compositor resampling. |
| Holds where motion was intended | Elements did not change between frames: a tween ends early, a hook reads stale state, or a CSS transition never seeks. |
| `browser exited` / GPU process crash | Try `--gl default` (the default) or `--capture screenshot --browser <chrome>`. |
| WebGL content missing or slow | Headless GL may fall back to software; try `--gl hardware`. Keep one GL mode per render so workers match. |
| Colors shifted in a player | Untagged or BT.601 files from other tools; render.mjs tags BT.709 and converts with the BT.709 matrix. |
| `could not remove temporary profile` | A Chrome child process still held the folder. Later runs delete `motion-render-*` profiles older than 6 hours. |
| Final file far larger than expected | Per-pixel grain or noise is nearly incompressible at CRF 16 (a 10 s grained piece reached 145 MB). Re-encode the master for the web with `-crf 22 -x264-params aq-mode=3` and compare a 2× crop; `-tune grain` keeps the size huge, CRF 24+ erases the grain. Or draw grain at 2+ px. |

## Projects already on another engine

Keep the engine a project already uses; do not migrate silently.

- HyperFrames (Apache-2.0, ships many releases per day): pin the exact version. It captures JPEG q80 frames by default and, on Windows, cannot capture atomically; use PNG frames for masters and verify duplicate frames. Its motion blur is configured through the producer API.
- Remotion: a company with more than three employees needs a paid license. In v4 set `--color-space bt709` (default math is BT.601) and `--image-format png` or JPEG quality ≥ 95 for masters. `HtmlInCanvasMotionBlur` averages in 8-bit; `CameraMotionBlur` is a trailing approximation that alters colors.
- Canvas/WebGL-only pieces can also export in the browser with WebCodecs plus Mediabunny at exact timestamps, without screenshots.
