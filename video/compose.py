"""Assemble the Aurelle film: title cards, the salon footage, her voice and the score.

    uv run --no-project --with numpy python video/compose.py            # 16:9, 1920x1080
    uv run --no-project --with numpy python video/compose.py --vertical # 9:16, 1080x1920

record.mjs rendered the salon frame by frame on a virtual clock, so its clips are already
a perfect 30 fps and need no retiming; its clips are also contiguous, so they join as one
continuous shot. Her voice is rebuilt from the buffers the page scheduled (sample-exact
against the picture). The score is rendered by score.mjs for this edit's exact length and
cues, then ducked under her voice.
"""

import json
import subprocess
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
VERTICAL = "--vertical" in sys.argv
FORMAT = "vertical" if VERTICAL else "wide"
WORK = HERE / ".work" / FORMAT
OUT = HERE / "out"
FPS = 30
RATE = 48000
SIZE = (1080, 1920) if VERTICAL else (1920, 1080)

# the edit: cards and the salon's clips, joined in this order. ("salon", [clips]) is one shot.
if VERTICAL:
    EDIT = [("card", "open"), ("salon", ["arrival", "discover", "compare"]), ("card", "craft"), ("card", "outro")]
else:
    EDIT = [("card", "open"), ("salon", ["arrival", "discover", "diamonds", "checkout"]), ("card", "craft"), ("card", "how"), ("card", "outro")]
FADE = 1.0  # crossfade between segments

ENCODE = ["-c:v", "libx264", "-preset", "slow", "-crf", "15", "-pix_fmt", "yuv420p", "-r", str(FPS)]
# screenshots are full-range BT.601 JPEGs; video is limited-range BT.709 (see the dossier notes)
TO_VIDEO_RANGE = "scale=in_range=pc:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p"
SETPARAMS = "setparams=range=tv:colorspace=bt709:color_primaries=bt709:color_trc=bt709"
TAGS = ["-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709"]
# a light grade for the room: a touch of warmth and contrast, a soft vignette
GRADE = "eq=contrast=1.04:saturation=1.03,colorbalance=rs=.015:gs=.004:bs=-.02:rh=.01:bh=-.015,vignette=angle=PI/5.2"


def run(*args: str) -> None:
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *args], check=True)


def card_frames(name: str) -> list[Path]:
    return sorted((WORK / "cards" / name).glob("*.jpg"))


def encode(name: str, frames: list[Path], grade: bool) -> Path:
    seq = WORK / f"seq_{name}"
    if seq.exists():
        for f in seq.iterdir():
            f.unlink()
    seq.mkdir(exist_ok=True)
    for i, f in enumerate(frames):
        (seq / f"{i:06d}.jpg").symlink_to(f)
    out = WORK / f"seg_{name}.mp4"
    vf = f"{GRADE},{TO_VIDEO_RANGE}" if grade else TO_VIDEO_RANGE
    run("-framerate", str(FPS), "-i", str(seq / "%06d.jpg"), "-vf", vf, *ENCODE, *TAGS, str(out))
    return out


def voice_track(clips: list[str], start: float, total: float, track: np.ndarray) -> None:
    """Place her voice, as the page played it, onto the film's timeline."""
    offset = start
    for name in clips:
        folder = WORK / "clips" / name
        meta = json.loads((folder / "clip.json").read_text())
        for ev in json.loads((folder / "voice.json").read_text()):
            pcm = np.frombuffer(__import__("base64").b64decode(ev["data"]), dtype="<i2").astype(np.float32) / 32767
            if ev["rate"] != RATE:
                n = int(len(pcm) * RATE / ev["rate"])
                pcm = np.interp(np.arange(n) * ev["rate"] / RATE, np.arange(len(pcm)), pcm).astype(np.float32)
            # frame k shows the clip's clock one step after it began
            at = int(round((offset + ev["t"] - 1 / FPS) * RATE))
            if at < 0:
                pcm, at = pcm[-at:], 0
            end = min(len(track), at + len(pcm))
            track[at:end] += pcm[: end - at]
        offset += meta["frames"] / FPS


def write_wav(path: Path, mono: np.ndarray) -> None:
    import wave

    data = (np.clip(mono, -1, 1) * 32767).astype("<i2").tobytes()
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(data)


def main() -> None:
    OUT.mkdir(exist_ok=True)
    segments = []  # (path, seconds, kind, name, clips)
    for kind, what in EDIT:
        if kind == "card":
            frames = card_frames(what)
            segments.append((encode(what, frames, False), len(frames) / FPS, kind, what, None))
        else:
            frames = [f for c in what for f in sorted((WORK / "clips" / c).glob("*.jpg"))]
            segments.append((encode("salon", frames, True), len(frames) / FPS, kind, "salon", what))
        print(f"  {segments[-1][3]}: {segments[-1][1]:.1f}s")

    # the timeline: where each segment starts once crossfades overlap them
    starts, t = [], 0.0
    for i, s in enumerate(segments):
        starts.append(t)
        t += s[1] - (FADE if i < len(segments) - 1 else 0)
    total = t

    # picture
    inputs, chain, prev = [], [], "0:v"
    for i, s in enumerate(segments):
        inputs += ["-i", str(s[0])]
        if i == 0:
            continue
        label = f"v{i}"
        chain.append(f"[{prev}][{i}:v]xfade=transition=fade:duration={FADE}:offset={starts[i]:.3f}[{label}]")
        prev = label
    chain.append(f"[{prev}]fade=t=in:st=0:d=0.8,fade=t=out:st={total - 1.6:.3f}:d=1.6,format=yuv420p,{SETPARAMS}[out]")
    picture = WORK / "picture.mp4"
    run(*inputs, "-filter_complex", ";".join(chain), "-map", "[out]", *ENCODE, *TAGS, "-profile:v", "high", str(picture))

    # her voice
    voice = np.zeros(int(total * RATE) + RATE, dtype=np.float32)
    cues, intensity = [], [[0, 0.32]]
    for (path, secs, kind, name, clips), at in zip(segments, starts):
        if kind == "salon":
            voice_track(clips, at, total, voice)
            arrival = json.loads((WORK / "clips" / clips[0] / "clip.json").read_text())["cues"]
            enter = at + arrival["enter"]
            cues += [{"at": enter + 0.15, "kind": "rise", "secs": 3.0}, {"at": enter + 0.2, "kind": "hit", "size": 0.9}]
            intensity += [[at, 0.5], [enter, 0.55], [enter + 1.5, 0.95], [at + arrival["greeting"], 0.7], [at + arrival["greeting"] + 8, 0.5], [at + secs - 4, 0.55]]
        elif name == "open":
            intensity += [[at + 2.0, 0.42], [at + secs, 0.5]]
        elif name == "craft":
            cues.append({"at": at + 0.4, "kind": "hit", "size": 0.55})
            cues += [{"at": at + 0.9 + i * 2.5, "kind": "glint"} for i in range(4)]
            intensity += [[at, 0.85], [at + secs, 0.8]]
        elif name == "how":
            intensity += [[at, 0.72], [at + secs, 0.78]]
        elif name == "outro":
            cues.append({"at": at + 0.35, "kind": "final"})
            intensity += [[at, 1.0], [total - 0.5, 0.0]]
    voice_wav = WORK / "voice.wav"
    write_wav(voice_wav, voice[: int(total * RATE)])
    plan = WORK / "score-plan.json"
    plan.write_text(json.dumps({"seconds": total, "cues": cues, "intensity": sorted(intensity)}))
    score_wav = WORK / "score.wav"
    subprocess.run(["node", str(HERE / "score.mjs"), str(plan), str(score_wav)], check=True)

    # the mix: the score steps back under her voice; everything to YouTube's loudness
    mix = WORK / "mix.m4a"
    graph = (
        "[1:a]highpass=f=90,equalizer=f=3200:t=q:w=1.2:g=2,aecho=0.85:0.4:38|61:0.08|0.05,pan=stereo|c0=c0|c1=c0,volume=1.0,asplit=2[v][key];"
        "[0:a]volume=0.62[m];"
        "[m][key]sidechaincompress=threshold=0.015:ratio=5:attack=60:release=900:makeup=1[duck];"
        "[duck][v]amix=inputs=2:normalize=0,loudnorm=I=-14:TP=-1.2:LRA=11,"
        f"afade=t=in:st=0:d=0.5,afade=t=out:st={total - 1.8:.3f}:d=1.8[a]"
    )
    run("-i", str(score_wav), "-i", str(voice_wav), "-filter_complex", graph, "-map", "[a]", "-ar", str(RATE), "-c:a", "aac", "-b:a", "256k", str(mix))

    final = OUT / ("aurelle-film-vertical.mp4" if VERTICAL else "aurelle-film.mp4")
    run("-i", str(picture), "-i", str(mix), "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "copy", "-shortest", "-movflags", "+faststart", str(final))
    # a poster frame: her greeting
    salon_at = starts[[s[2] for s in segments].index("salon")]
    greet = json.loads((WORK / "clips" / "arrival" / "clip.json").read_text())["cues"]["greeting"]
    run("-ss", f"{salon_at + greet + 2.5:.2f}", "-i", str(final), "-frames:v", "1", "-q:v", "2", str(final.with_suffix(".jpg")))
    print(f"\n{final.relative_to(HERE.parent)}  {total:.1f}s  {final.stat().st_size / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
