# Delivery: rates, formats, color and destinations

Read when choosing export settings, preparing masters or overlays, or diagnosing an encoded file. A spec from the client or the destination overrides these defaults. Platform duration and size limits change often, so check the current upload limit before promising one. The dimensions, rates, and codecs below are stable working defaults.

## Frame rate

| Look or destination | Rate |
|---|---|
| Motion graphics for screens, social, web, UI pieces | 60 |
| Cinematic, trailer, filmic title cards | 24 (or 23.976 to match film footage), 180° shutter |
| Footage-led social edits shot at 30 | 30 |
| PAL broadcast, European venues | 25 or 50 |
| NTSC broadcast | 29.97 or 59.94 (`30000/1001`, `60000/1001`) |

Author at the delivery rate (`data-fps`) and render natively. Rate conversion after rendering adds judder or blended frames. When a second rate is required, re-render from the composition. Make a conversion only as a separate, reviewed step, and check cadence, text, and sync.

## Destinations

| Destination | Size | Container and codec | Notes |
|---|---|---|---|
| YouTube | 1920×1080 or 3840×2160 | MP4, H.264 High, AAC 48 kHz | 4K upload gets a better encode even for 1080p viewers |
| YouTube Shorts, TikTok, Reels | 1080×1920 | MP4, H.264, AAC | vertical safe box in `direction.md`; first frame already moving |
| Instagram or LinkedIn feed | 1080×1350 (4:5) or 1080×1080 | MP4, H.264 | 4:5 takes the most feed height |
| X | 1920×1080 or 1080×1920 | MP4, H.264 | keep the bitrate moderate; re-encodes are aggressive |
| Web hero or background loop | 1920×1080 or 1280×720 | MP4 H.264 plus WebM AV1 or VP9 | muted, 4-10 s loop, 1-5 MB, poster image, pause control (`web-runtime.md`) |
| Presentation (PowerPoint, Keynote, Slides) | 1920×1080 | MP4, H.264, 30 or 60 fps | test on the venue machine |
| Editor overlay | composition size | MOV ProRes 4444 with alpha (`--transparent`) | for After Effects, Premiere, Resolve, Final Cut |
| Broadcast | 1920×1080 | per the station spec (often ProRes 422 HQ or XDCAM) | EBU R95 safe areas, -23 LUFS |
| LED wall or projection | the native pixel map | per the media server (often ProRes or HAP) | no 1 px lines; heavier weights |

Use even dimensions for 4:2:0 output. A new aspect ratio is a recomposition with new root attributes and a new layout. Never crop a 16:9 piece into 9:16.

## Masters and deliverables

- Keep a high-quality master (the `render.mjs` default H.264 at CRF 16, or a PNG sequence for later grading) separate from the upload copies.
- Make only the deliverables the request names. Write every revision to a new path and never overwrite an accepted file.
- Gradient-heavy, glow, or dark pieces band in 8-bit: use `--codec hevc` or `av1` (10-bit) when the destination plays them, or add grain of at least 2 px.
- Thin colored text on controlled playback can use `--chroma 444`. Platforms re-encode to 4:2:0, so test the upload instead.

## Color

`render.mjs` captures sRGB and encodes BT.709 with matching tags and conversion matrix. Tags alone do not convert pixels: a file from another tool tagged BT.709 but converted with BT.601 shifts colors in players. Check with `media.py verify --require-bt709`. HDR needs its own pipeline. Tagging an SDR capture as HDR does not make it HDR.

If one player looks washed out, compare the same decoded frame and a known neutral patch with the master. Inspect matrix, range, transfer and primaries before changing the grade. Compare the actual destination player with a second playback path. Keep any player-specific experiment separate from the master.

## Alpha

Keep a ProRes 4444 `.mov` master for editors. For browsers, test [VP9 WebM with alpha](https://developer.chrome.com/blog/alpha-transparency-in-chrome-video/) and, where required, [HEVC with alpha](https://developer.apple.com/documentation/avfoundation/using-hevc-video-with-alpha) from a capable encoder. The starter's HEVC MP4 is opaque. Check which source the target player actually chose. A codec match alone cannot prove alpha survived decoding.

Sample known opaque and transparent pixels with an alpha-aware decoder. Composite the encoded clip over light and dark backgrounds in the target tool. Inspect soft edges in motion for a matte, halos or lost transparency.

## GIF

GIF delays are in centiseconds, so only 25 fps (4 cs) and 50 fps (2 cs) play at an exact rate. `render.mjs` defaults to 25 (`--gif-fps`). Keep GIFs short, small, and flat-colored. Gradients dither badly, so prefer a muted MP4 where the destination allows one.

## Loops

Render frames 0 to N-1 of an N-frame period; rendering frame N duplicates frame 0 and causes a hitch. The audio loop length is exactly N / fps. Check the seam in the actual player, because browsers can add a gap when they loop video.
