"""Animated posts: GIFs (and MP4s, when ffmpeg is there) from the frames brand/render.mjs records
(node brand/render.mjs gif).

Each brand/social/_gif/<name>/ holds the screencast's PNG frames and frames.json with their times.
The frames are sampled at a steady rate (the screencast only sends a frame when the page changes),
share one palette taken from frames across the whole clip (so colours don't flicker from frame to
frame), and repeated frames are merged into one longer one. Output: posts/<name>.gif and <name>.mp4
at the repository root (not in git: the ready posts are published from there).

    python brand/tools/make_gif.py [size]      # size in px, 720 unless given
"""

import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

from PIL import Image

BRAND = Path(__file__).resolve().parent.parent
FRAMES = BRAND / "social" / "_gif"
OUT = BRAND.parent / "posts"
FRAME_MS = 40  # 25 frames a second; GIF delays are in hundredths of a second
COLORS = 255


def frame_at(frames, ms):
    """The last frame shown at this moment (the page didn't change after it)."""
    shown = frames[0]
    for frame in frames:
        if frame["ms"] > ms:
            break
        shown = frame
    return shown


def make(name, size):
    src = FRAMES / name
    index = json.loads((src / "frames.json").read_text(encoding="utf-8"))
    frames = index["frames"]
    times = range(0, index["lengthMs"], FRAME_MS)
    picked = [frame_at(frames, ms)["file"] for ms in times]

    cache = {}

    def load(file):
        if file not in cache:
            cache[file] = Image.open(src / file).convert("RGB").resize((size, size), Image.LANCZOS)
        return cache[file]

    # One palette for the whole clip: from a strip of frames spread over it
    samples = [load(file) for file in picked[:: max(1, len(picked) // 12)]]
    strip = Image.new("RGB", (size, size * len(samples)))
    for i, image in enumerate(samples):
        strip.paste(image, (0, i * size))
    palette = strip.quantize(colors=COLORS, method=Image.Quantize.MEDIANCUT)

    # Repeated frames become one frame shown longer
    images, durations = [], []
    for file in picked:
        if images and file == images[-1][0]:
            durations[-1] += FRAME_MS
            continue
        images.append((file, load(file).quantize(palette=palette, dither=Image.Dither.NONE)))
        durations.append(FRAME_MS)

    OUT.mkdir(parents=True, exist_ok=True)
    target = OUT / f"{name}.gif"
    first, *rest = [image for _, image in images]
    first.save(target, save_all=True, append_images=rest, duration=durations, loop=0, optimize=False, disposal=1)
    print(f"{target.relative_to(BRAND.parent)}: {len(images)} frames, {sum(durations) / 1000:.1f} s, {target.stat().st_size / 1024 / 1024:.1f} MB")


def ffmpeg_path():
    """ffmpeg on PATH, or where winget puts it (a new PATH reaches only new shells)."""
    found = shutil.which("ffmpeg")
    if found:
        return found
    packages = Path(os.environ.get("LOCALAPPDATA", "")) / "Microsoft" / "WinGet" / "Packages"
    return next((str(p) for p in sorted(packages.glob("Gyan.FFmpeg*/*/bin/ffmpeg.exe"))), None)


def make_mp4(name, ffmpeg):
    """The same clip as an MP4 for video posts: 1080 square, 60 fps, H.264 with a silent AAC track
    (some networks refuse a video without sound), from the full-size frames at their own times."""
    src = FRAMES / name
    index = json.loads((src / "frames.json").read_text(encoding="utf-8"))
    frames = index["frames"]
    # ffconcat: each frame shown until the next one, the last for the hold at the end
    lines = ["ffconcat version 1.0"]
    for frame, following in zip(frames, frames[1:] + [None]):
        until = following["ms"] if following else index["lengthMs"]
        lines += [f"file '{frame['file']}'", f"duration {max(until - frame['ms'], 1) / 1000:.3f}"]
    lines.append(f"file '{frames[-1]['file']}'")
    (src / "frames.ffconcat").write_text("\n".join(lines) + "\n", encoding="utf-8")

    OUT.mkdir(parents=True, exist_ok=True)
    target = OUT / f"{name}.mp4"
    # fmt: off
    subprocess.run([
        ffmpeg, "-hide_banner", "-loglevel", "error", "-y",
        "-f", "concat", "-safe", "0", "-i", str(src / "frames.ffconcat"),
        "-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=48000",
        "-vf", "fps=60,format=yuv420p",
        "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-profile:v", "high", "-r", "60",
        "-c:a", "aac", "-b:a", "128k",
        # The clip's own length: ffconcat's repeated last entry would add its duration once more
        "-t", f"{index['lengthMs'] / 1000:.3f}",
        "-movflags", "+faststart",
        str(target),
    ], check=True)
    # fmt: on
    print(f"{target.relative_to(BRAND.parent)}: 1080x1080, 60 fps, {index['lengthMs'] / 1000:.1f} s, {target.stat().st_size / 1024 / 1024:.1f} MB")


if __name__ == "__main__":
    size = int(sys.argv[1]) if len(sys.argv) > 1 else 720
    ffmpeg = ffmpeg_path()
    if not ffmpeg:
        print("ffmpeg not found: GIFs only (winget install Gyan.FFmpeg for the MP4s)")
    for directory in sorted(FRAMES.iterdir()):
        if (directory / "frames.json").exists():
            make(directory.name, size)
            if ffmpeg:
                make_mp4(directory.name, ffmpeg)
