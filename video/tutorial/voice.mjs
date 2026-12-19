// Puts her voice back under the store footage: every footage beat gets the voice the page
// played during that stretch of its clip (voice.json from record.mjs --tutorial); the rest of
// the track stays silent for the narration. Muxes it into out/aurelle-tutorial.mp4.
//   node video/tutorial/voice.mjs
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { BEATS } from "./beats.mjs";
import { seconds } from "./timing.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const WORK = join(HERE, "..", ".work", "tutorial");
const OUT = join(HERE, "..", "out");
const RATE = 48000;
const FPS = 30;

const total = BEATS.reduce((s, b) => s + seconds(b), 0);
const track = new Float32Array(Math.ceil(total * RATE) + RATE);
let clock = 0;
for (const b of BEATS) {
  const secs = seconds(b);
  if (b.shot.clip) {
    const from = b.shot.from ?? 0;
    const events = JSON.parse(readFileSync(join(WORK, "clips", b.shot.clip, "voice.json"), "utf8"));
    for (const ev of events) {
      const raw = Buffer.from(ev.data, "base64");
      const n = raw.length >> 1;
      const step = ev.rate / RATE;
      // the clip's first frame shows its clock one step after it began
      const start = ev.t - 1 / FPS - from;
      for (let k = 0; ; k++) {
        const t = start + k / RATE;
        if (t >= secs) break;
        const si = Math.floor(k * step);
        if (si >= n) break;
        if (t < 0) continue;
        track[Math.floor((clock + t) * RATE)] += raw.readInt16LE(si * 2) / 32768;
      }
    }
  }
  clock += secs;
}
const pcm = Buffer.alloc(track.length * 2);
for (let i = 0; i < track.length; i++) pcm.writeInt16LE(Math.max(-1, Math.min(1, track[i])) * 32767, i * 2);
const raw = join(WORK, "voice.pcm");
writeFileSync(raw, pcm);
if (process.env.NOMUX) process.exit(0); // mix.mjs takes it from here
const final = join(OUT, "aurelle-tutorial.mp4");
const r = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", join(OUT, "aurelle-tutorial-silent.mp4"),
  "-f", "s16le", "-ar", String(RATE), "-ac", "1", "-i", raw,
  "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-af", "loudnorm=I=-18:TP=-1.5,aresample=48000", "-c:a", "aac", "-b:a", "192k", "-ac", "2", "-shortest", "-movflags", "+faststart", final], { stdio: "inherit" });
if (r.status !== 0) process.exit(1);
console.log(final);
