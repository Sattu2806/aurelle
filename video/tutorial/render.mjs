// Renders the tutorial (silent, 1920x1080, 30 fps) from beats.mjs.
//
//   node video/tutorial/render.mjs            every beat, then the joined video
//   node video/tutorial/render.mjs 12         one beat (by index), for checking a shot
//   REUSE=1 node video/tutorial/render.mjs   keep stage shots already rendered
//
// Stage beats are drawn by stage.html on a virtual clock and piped straight into ffmpeg
// (no frames on disk). Footage beats are cut from .work/tutorial/clips/<clip>.mp4 (record.mjs
// --tutorial), zoomed if asked, and held on their last frame when the voiceover runs longer.
// Also writes out/tutorial-narration.txt (the script with timestamps) and .srt.
import hljs from "highlight.js";
import puppeteer from "puppeteer-core";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { BEATS, WPM } from "./beats.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const VIDEO = join(HERE, "..");
const WORK = join(VIDEO, ".work", "tutorial");
const SEG = join(WORK, "seg");
const CLIPS = join(WORK, "clips");
const OUT = join(VIDEO, "out");
const FPS = 30;
mkdirSync(SEG, { recursive: true });
mkdirSync(OUT, { recursive: true });

const ENC = ["-c:v", "libx264", "-preset", "medium", "-crf", "17", "-pix_fmt", "yuv420p", "-r", String(FPS),
  "-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709"];
const RANGE = "scale=in_range=pc:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p";

/** How long a beat runs: its words at WPM, a breath after, never shorter than 3 s. */
export function seconds(b) {
  const words = b.say.trim() ? b.say.trim().split(/\s+/).length : 0;
  return Math.max(b.min ?? 3, words ? (words / WPM) * 60 + 0.9 : 0);
}

function highlight(lang, code) {
  return code.split("\n").map((line) => hljs.highlight(line, { language: lang }).value);
}

async function stageBeat(page, b, i, secs) {
  const scene = { ...b.shot };
  if (scene.type === "code") {
    scene.lines = highlight(scene.lang, scene.code);
    delete scene.code;
  }
  const out = join(SEG, `${String(i).padStart(3, "0")}.mp4`);
  const ff = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "image2pipe", "-framerate", String(FPS), "-i", "-", "-vf", RANGE, ...ENC, out], { stdio: ["pipe", "inherit", "inherit"] });
  const n = Math.round(secs * FPS);
  let last = null;
  let buf = null;
  for (let f = 0; f < n; f++) {
    const key = await page.evaluate((s, t) => window.render(s, t), scene, f / FPS);
    if (key !== last || !buf) {
      buf = Buffer.from((await page.screenshot({ type: "jpeg", quality: 95, encoding: "base64" })), "base64");
      last = key;
    }
    if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once("drain", r));
  }
  ff.stdin.end();
  await new Promise((r) => ff.on("close", r));
  return out;
}

function footageBeat(b, i, secs) {
  const { clip, from = 0, zoom = 1, cx = 0.5, cy = 0.5 } = b.shot;
  const src = join(CLIPS, `${clip}.mp4`);
  if (!existsSync(src)) throw new Error(`missing footage ${src}: run record.mjs --tutorial first`);
  const out = join(SEG, `${String(i).padStart(3, "0")}.mp4`);
  const crop = zoom > 1
    ? `crop=iw/${zoom}:ih/${zoom}:(iw-iw/${zoom})*${cx}:(ih-ih/${zoom})*${cy},scale=1920:1080:flags=lanczos,`
    : "";
  // hold the last frame if the clip runs out before the voiceover does
  const r = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-ss", String(from), "-i", src,
    "-vf", `${crop}tpad=stop_mode=clone:stop_duration=${secs},trim=duration=${secs},setpts=PTS-STARTPTS,format=yuv420p`,
    "-an", ...ENC, out], { stdio: "inherit" });
  if (r.status !== 0) throw new Error(`ffmpeg failed on beat ${i}`);
  return out;
}

const stamp = (s) => {
  const m = Math.floor(s / 60), sec = s - m * 60;
  return `${String(m).padStart(2, "0")}:${sec.toFixed(1).padStart(4, "0")}`;
};
const srtStamp = (s) => {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = Math.floor(s % 60), ms = Math.round((s % 1) * 1000);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")},${String(ms).padStart(3, "0")}`;
};

const only = process.argv[2] !== undefined ? Number(process.argv[2]) : null;
const browser = await puppeteer.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  args: ["--window-size=1280,720", "--force-device-scale-factor=1.5", "--hide-scrollbars", "--force-color-profile=srgb", "--allow-file-access-from-files"],
  defaultViewport: { width: 1280, height: 720, deviceScaleFactor: 1.5 },
});
try {
  const page = await browser.newPage();
  await page.goto(pathToFileURL(join(HERE, "stage.html")).href, { waitUntil: "networkidle0" });
  await page.evaluate(() => window.ready());
  const segs = [];
  let clock = 0;
  const sheet = [];
  const srt = [];
  let chapter = 0;
  for (const [i, b] of BEATS.entries()) {
    const secs = seconds(b);
    if (only === null || only === i) {
      const t0 = Date.now();
      const done = join(SEG, `${String(i).padStart(3, "0")}.mp4`);
      // REUSE=1: keep stage shots already rendered (footage is cheap to cut again)
      if (process.env.REUSE && !b.shot.clip && existsSync(done)) segs.push(done);
      else segs.push(b.shot.clip ? footageBeat(b, i, secs) : await stageBeat(page, b, i, secs));
      console.log(`${String(i).padStart(3)}  ${stamp(clock)}  ${secs.toFixed(1).padStart(5)} s  ${b.shot.clip ? `footage ${b.shot.clip}` : b.shot.type}  (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
    }
    if (b.ch !== chapter) {
      chapter = b.ch;
      sheet.push(`\n=== Chapter ${b.ch} · ${stamp(clock)} ===`);
    }
    if (b.say) {
      sheet.push(`[${stamp(clock)}] ${b.say}`);
      srt.push(`${srt.length + 1}\n${srtStamp(clock)} --> ${srtStamp(clock + secs - 0.6)}\n${b.say}\n`);
    }
    clock += secs;
  }
  writeFileSync(join(OUT, "tutorial-narration.txt"), `Aurelle tutorial: read along with the picture (${WPM} words a minute).\nTotal ${stamp(clock)}.\n${sheet.join("\n")}\n`);
  writeFileSync(join(OUT, "tutorial-narration.srt"), srt.join("\n"));
  if (only === null) {
    const list = join(WORK, "segs.txt");
    writeFileSync(list, segs.map((s) => `file '${s}'`).join("\n"));
    const final = join(OUT, "aurelle-tutorial-silent.mp4");
    spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", list, "-c", "copy", "-movflags", "+faststart", final], { stdio: "inherit" });
    console.log(`\n${final}  ${stamp(clock)}`);
  }
} finally {
  await browser.close();
}
