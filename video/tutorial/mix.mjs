// The final sound: the voiceover, her voice under the store footage, and music in every gap
// of 10 s or more where the voiceover is silent (faded in and out, ducked under her voice).
// Writes out/aurelle-tutorial-final.mp4 and out/aurelle-tutorial-final-audio.m4a.
//   node video/tutorial/mix.mjs <voiceover.mp3>
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const WORK = join(HERE, "..", ".work", "tutorial");
const OUT = join(HERE, "..", "out");
const VO = process.argv[2];
const GAP = 10; // seconds of silence before music comes in
const FADE = 1.8;

const run = (args) => {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-y", ...args], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(r.stderr.slice(-800));
  return r.stderr;
};

// her voice, placed on the voiceover timeline
spawnSync("node", [join(HERE, "voice.mjs")], { env: { ...process.env, NOMUX: "1" }, stdio: "inherit" });

// the gaps: where the voiceover is quiet for GAP seconds or more
const log = run(["-i", VO, "-af", `silencedetect=noise=-38dB:d=${GAP}`, "-f", "null", "-"]);
const total = Number(/Duration: (\d+):(\d+):([\d.]+)/.exec(log).slice(1).reduce((a, x, i) => a + Number(x) * [3600, 60, 1][i], 0));
const gaps = [];
for (const m of log.matchAll(/silence_start: ([\d.]+)[\s\S]*?silence_end: ([\d.]+)/g)) gaps.push([Number(m[1]), Number(m[2])]);
const tail = /silence_start: ([\d.]+)(?![\s\S]*silence_end)/.exec(log);
if (tail) gaps.push([Number(tail[1]), total]);
console.log(`music in ${gaps.length} gaps:`, gaps.map(([a, b]) => `${a.toFixed(1)}–${b.toFixed(1)}`).join(", ") || "none");

// music level: rises over FADE into each gap, falls over FADE before the voice returns
const env = gaps.length
  ? gaps.map(([a, b]) => `clip((t-${a.toFixed(2)})/${FADE},0,1)*clip((${b.toFixed(2)}-t)/${FADE},0,1)`).join("+")
  : "0";
const graph = [
  "[0:a]aresample=48000,highpass=f=70,acompressor=threshold=-20dB:ratio=3:attack=10:release=200,loudnorm=I=-16:TP=-1.5,asplit=2[vo][vokey]",
  // she speaks in the store shots while the voiceover talks over them: keep her well under it
  "[1:a]aresample=48000,volume=0.8[her0]",
  "[her0][vokey]sidechaincompress=threshold=0.015:ratio=10:attack=20:release=400[her1]",
  "[her1]asplit=2[her][key]",
  `[2:a]aresample=48000,aloop=loop=-1:size=${128 * 48000},atrim=0:${total.toFixed(2)},volume='0.35*min(1,${env})':eval=frame[bed]`,
  "[bed][key]sidechaincompress=threshold=0.02:ratio=6:attack=40:release=700[music]",
  "[vo][her][music]amix=inputs=3:normalize=0,loudnorm=I=-14:TP=-1.2:LRA=11[a]",
].join(";");
const audio = join(OUT, "aurelle-tutorial-final-audio.m4a");
run(["-i", VO, "-f", "s16le", "-ar", "48000", "-ac", "1", "-i", join(WORK, "voice.pcm"), "-i", join(WORK, "music.wav"),
  "-filter_complex", graph, "-map", "[a]", "-c:a", "aac", "-b:a", "256k", "-ac", "2", audio]);
const final = join(OUT, "aurelle-tutorial-final.mp4");
run(["-i", join(OUT, "aurelle-tutorial-silent.mp4"), "-i", audio, "-map", "0:v", "-map", "1:a", "-c", "copy", "-shortest", "-movflags", "+faststart", final]);
console.log(final, "\n" + audio);
