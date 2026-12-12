# Render the studies

Run these commands from the repository root. Use a fresh output directory for each pass. The HTML studies and the Blender scenes are independent. The showreel uses the nine encoded studies in [docs/assets](../docs/assets).

## Four canvas loops

```sh
node SKILLS/motion-design/scripts/render.mjs examples/studies.html --root . --serve
node SKILLS/motion-design/scripts/render.mjs examples/studies.html --root . --workers 3 --shutter 0 --out renders/studies
```

Stop the preview before rendering. The output holds 480 PNGs at 1280 × 720. The four studies share a 30 fps clock. Each scene computes its state from a local frame between 0 and 119. Try a change in [studies.js](studies.js) and compare the last pose with the first.

| Study | First frame | What to inspect |
|---|---:|---|
| Tempo | 0 | Opposite rows move one full word width. Check the cuts through the lettering. |
| Afterglow | 120 | Distant ridges travel less than foreground ridges. Watch the space between the sun and the title. |
| Orbit | 240 | The sleeve and vinyl move apart while the record completes one turn. |
| Signal | 360 | Two frequencies travel in opposite directions. Follow one crossing across the seam. |

For example, export Orbit with FFmpeg. Change the first frame and output filename for the other loops.

```sh
ffmpeg -framerate 30 -start_number 240 -i renders/studies/frame-%05d.png -frames:v 120 -vf "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv" -c:v libx264 -crf 22 -g 30 -movflags +faststart renders/orbit.mp4
```

## Three rotating sculptures

Use Blender with Cycles. The published studies were rendered in Blender 5.3.1. The script starts from an empty scene in a background process. Run a three-frame preview first. To use a supported GPU, add `--device OPTIX`, `--device CUDA`, `--device HIP` or `--device METAL` after the script options.

```sh
blender --background --factory-startup --python-exit-code 1 --python examples/coil.py -- --form coil --size 560 --preview --out renders/proof
blender --background --factory-startup --python-exit-code 1 --python examples/coil.py -- --form coil --size 1240 --samples 8 --out renders/coil
ffmpeg -framerate 30 -i renders/coil/%04d.png -vf "scale=1120:1120:out_color_matrix=bt709,format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv" -c:v libx264 -crf 21 -g 30 -movflags +faststart renders/coil.mp4
```

Choose `fold` or `bloom` for the other sculptures. Each revolves by one third of a turn on its symmetry axis before the tilt is applied. Render frames 0 through 239. Frame 240 would duplicate the first pose.

## Sound and edit

The score uses deterministic oscillators, filtered noise and stereo placement at 48 kHz. The edit cuts on bar boundaries at 120 BPM. Create the output directory first if you skipped the render steps.

```sh
node -e "require('node:fs').mkdirSync('renders',{recursive:true})"
node examples/score.mjs renders/mix.wav
python SKILLS/motion-design/scripts/media.py audio renders/mix.wav --mode finalize --lufs -16 --peak -1.5 --output renders/score.wav
python examples/reel.py renders/score.wav renders/reel.mp4
python SKILLS/motion-design/scripts/media.py verify renders/reel.mp4 --require-bt709 --lufs -16
python SKILLS/motion-design/scripts/media.py flash renders/reel.mp4
python SKILLS/motion-design/scripts/media.py flash renders/reel.mp4 --area 0.013
```

Watch the complete edit with sound, then mute it and check the sequence again. The gallery presents the full eight-second product cuts. The reel uses a four-second excerpt of each.
