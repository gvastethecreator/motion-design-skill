"""Assemble the nine local studies with FFmpeg. Run after generating the score."""
from pathlib import Path
import subprocess
import sys

assets = Path(__file__).resolve().parents[1] / "docs" / "assets"
# Asset, in point, seconds. Every cut falls on a bar at 120 BPM.
cuts = [
    ("coil", 0, 2), ("tempo", 1, 2), ("orbit", .5, 2), ("cozy", 2.3, 4),
    ("fold", 1, 2), ("signal", .8, 2), ("tokens", 2.3, 4),
    ("bloom", .5, 2), ("afterglow", 0, 4),
]
cmd = ["ffmpeg", "-n", "-loglevel", "error", "-filter_complex_threads", "3"]
filters = []
for i, (name, start, duration) in enumerate(cuts):
    cmd.extend(["-threads", "2", "-ss", str(start), "-t", str(duration), "-i", str(assets / (name + ".mp4"))])
    filters.append(f"[{i}:v]fps=30,scale=1280:720:force_original_aspect_ratio=decrease,"
                   f"pad=1280:720:(ow-iw)/2:(oh-ih)/2:color=0x111111,setsar=1,setpts=PTS-STARTPTS[v{i}]")
filters.append("".join(f"[v{i}]" for i in range(len(cuts))) + f"concat=n={len(cuts)}:v=1:a=0,"
               "setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv[v]")
cmd.extend(["-i", sys.argv[1], "-filter_complex", ";".join(filters),
            "-map", "[v]", "-map", f"{len(cuts)}:a", "-c:a", "aac", "-b:a", "192k",
            "-c:v", "libx264", "-threads", "5", "-pix_fmt", "yuv420p", "-preset", "medium",
            "-crf", "19", "-colorspace", "bt709", "-color_trc", "bt709", "-color_primaries", "bt709",
            "-movflags", "+faststart", sys.argv[2]])
subprocess.run(cmd, check=True)
