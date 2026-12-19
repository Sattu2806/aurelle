// Records the salon for the film, frame by frame, with her voice.
//
//   pnpm build && node video/record.mjs              the 16:9 film's clips
//   node video/record.mjs --vertical                  the 9:16 cut (a phone-shaped window)
//   node video/record.mjs --only arrival              stop after one clip
//
// Starts its own `next start` on :5810 (the concierge and her voice use GEMINI_API_KEY from
// the environment) and drives real Chrome on a virtual clock (clock.mjs): each film frame is
// stepped, rendered supersampled and saved, so motion is perfectly even at any render cost.
// Writes .work/<format>/clips/<name>/{000000.jpg..., clip.json, voice.json}.
import puppeteer from "puppeteer-core";
import { spawn } from "node:child_process";
import { createWriteStream, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { virtualClock } from "./clock.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const argv = process.argv.slice(2);
const VERTICAL = argv.includes("--vertical");
// --tutorial: the silent footage for the build tutorial (no captions, a clip per demo moment, encoded as it is drawn)
const TUTORIAL = argv.includes("--tutorial");
const ONLY = argv.includes("--only") ? argv[argv.indexOf("--only") + 1] : null;
const PORT = 5810;
const SITE = process.env.URL ?? `http://127.0.0.1:${PORT}`;
const FPS = 30;
const WORK = join(HERE, ".work", TUTORIAL ? "tutorial" : VERTICAL ? "vertical" : "wide");
// laid out at a laptop width (or a phone's); every frame a full 1920x1080 (or 1080x1920),
// the 3D drawn at a higher ratio still and scaled down: supersampled
const VIEW = VERTICAL ? { width: 432, height: 768, deviceScaleFactor: 2.5 } : { width: 1280, height: 720, deviceScaleFactor: 1.5 };
const RENDER = VERTICAL ? { dpr: 3.4, msaa: 4 } : { dpr: 2.2, msaa: 4 };

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
mkdirSync(WORK, { recursive: true });

// --- our own server -------------------------------------------------------------------

let server = null;
async function serve() {
  if (process.env.URL) return;
  server = spawn("npx", ["next", "start", "-p", String(PORT), "-H", "127.0.0.1"], { cwd: ROOT, env: process.env, stdio: ["ignore", "pipe", "pipe"], detached: true });
  const log = createWriteStream(join(WORK, "web.log"));
  server.stdout.pipe(log);
  server.stderr.pipe(log);
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    try {
      if ((await fetch(SITE)).status < 500) return;
    } catch {}
    await sleep(400);
  }
  throw new Error("next start never came up: see video/.work/*/web.log (did you `pnpm build`?)");
}
const stopServer = () => {
  try {
    if (server) process.kill(-server.pid, "SIGTERM");
  } catch {}
};
process.on("exit", stopServer);
process.on("SIGINT", () => process.exit(130));

// --- drawn over the site: a pointer (headless Chrome has none) and lower-thirds --------

function overlay(vertical, render) {
  window.__quality = render;
  const install = () => {
    if (document.getElementById("__v_cursor")) return;
    const style = document.createElement("style");
    style.textContent = `
      #__v_cursor { position: fixed; left: 0; top: 0; z-index: 2147483647; pointer-events: none; opacity: 0;
        transition: opacity .35s ease; transform: translate(-80px, -80px);
        filter: drop-shadow(0 3px 8px rgba(0,0,0,.45)); }
      #__v_cursor.on { opacity: 1; }
      #__v_ripple { position: fixed; z-index: 2147483646; pointer-events: none; width: 38px; height: 38px;
        margin: -19px 0 0 -19px; border-radius: 50%; border: 2px solid #c6a56b; opacity: 0; }
      #__v_ripple.go { animation: __v_ripple .55s cubic-bezier(.2,.7,.3,1); }
      @keyframes __v_ripple { from { opacity: .9; transform: scale(.25); } to { opacity: 0; transform: scale(1.35); } }
      #__v_caption { position: fixed; z-index: 2147483645; pointer-events: none;
        ${vertical ? "left: 24px; right: 24px; top: 96px;" : "left: 54px; top: 112px; max-width: 430px;"}
        opacity: 0; transform: translateY(10px); filter: blur(5px);
        transition: opacity .8s cubic-bezier(.22,1,.36,1), transform .8s cubic-bezier(.22,1,.36,1), filter .8s ease; }
      #__v_caption.on { opacity: 1; transform: none; filter: blur(0); }
      /* while a caption shows, the corner of the frame dims like a lens vignette, so the words read over pale walls */
      #__v_scrim { position: fixed; left: 0; top: 0; z-index: 2147483644; pointer-events: none; opacity: 0;
        width: ${vertical ? "100vw" : "62vw"}; height: ${vertical ? "42vh" : "70vh"};
        background: radial-gradient(${vertical ? "130% 100% at 0% 0%" : "100% 100% at 0% 0%"}, rgba(12,9,7,.62) 0%, rgba(12,9,7,.36) 38%, rgba(12,9,7,.12) 62%, rgba(12,9,7,0) 82%);
        transition: opacity 1s ease; }
      #__v_scrim.on { opacity: 1; }
      #__v_caption .k { display: block; font-family: var(--font-jost), system-ui; font-size: ${vertical ? 10 : 11}px; font-weight: 500;
        letter-spacing: .34em; text-transform: uppercase; color: #dcbc7c; text-shadow: 0 1px 14px rgba(0,0,0,.7); }
      #__v_caption .k:empty { display: none; }
      #__v_caption .t { display: block; margin-top: 10px; font-family: var(--font-cormorant), "Cormorant Garamond", serif;
        font-size: ${vertical ? 26 : 32}px; line-height: 1.1; color: #fbf6ee;
        text-shadow: 0 2px 24px rgba(0,0,0,.8), 0 0 3px rgba(0,0,0,.45); }
      #__v_caption .rule { display: block; width: 46px; height: 1px; margin-top: 16px; background: #c6a56b; opacity: .85; }
      nextjs-portal { display: none !important; }
      /* the film shows the room, not the sound switch */
      button[aria-pressed] { visibility: hidden !important; }
    `;
    document.head.appendChild(style);
    const cursor = document.createElement("div");
    cursor.id = "__v_cursor";
    cursor.innerHTML = `<svg width="22" height="28" viewBox="0 0 24 30"><path d="M2 2 L2 24 L8 18.5 L12.2 27.5 L16 25.8 L11.9 17 L20 17 Z" fill="#fff" stroke="#1b1714" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
    const ripple = document.createElement("div");
    ripple.id = "__v_ripple";
    const caption = document.createElement("div");
    caption.id = "__v_caption";
    caption.innerHTML = `<span class="k"></span><span class="t"></span><span class="rule"></span>`;
    const scrim = document.createElement("div");
    scrim.id = "__v_scrim";
    document.body.append(scrim, caption, ripple, cursor);
    document.addEventListener("mousemove", (e) => (cursor.style.transform = `translate(${e.clientX - 2}px, ${e.clientY - 2}px)`), true);
    document.addEventListener("mousedown", (e) => {
      if (!cursor.classList.contains("on")) return;
      ripple.style.left = `${e.clientX}px`;
      ripple.style.top = `${e.clientY}px`;
      ripple.classList.remove("go");
      void ripple.offsetWidth;
      ripple.classList.add("go");
    }, true);
    window.__v = {
      cursor: (on) => cursor.classList.toggle("on", on),
      caption(text, kicker = "") {
        caption.classList.remove("on");
        scrim.classList.toggle("on", !!text);
        setTimeout(() => {
          caption.querySelector(".k").textContent = kicker;
          caption.querySelector(".t").textContent = text;
          if (text) caption.classList.add("on");
        }, caption.querySelector(".t").textContent ? 700 : 0);
      },
    };
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", install);
  else install();
}

// --- the film's clock: everything below happens in frames ------------------------------

let page;
let cdp;
let clip = null;
async function frame() {
  await page.evaluate((ms) => window.__vt.step(ms), 1000 / FPS);
  if (!clip) return;
  const { data } = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 94, captureBeyondViewport: false });
  const buf = Buffer.from(data, "base64");
  clip.n++;
  if (clip.ff) {
    // straight into the encoder: a long take never lands on disk as thousands of JPEGs
    if (!clip.ff.stdin.write(buf)) await new Promise((r) => clip.ff.stdin.once("drain", r));
  } else clip.writes.push(writeFile(join(clip.dir, `${String(clip.n - 1).padStart(6, "0")}.jpg`), buf));
}
const hold = async (sec) => {
  for (let i = 0; i < Math.round(sec * FPS); i++) await frame();
};
async function until(cond, maxSec = 90, arg) {
  for (let i = 0; i < maxSec * FPS; i++) {
    if (await page.evaluate(cond, arg)) return;
    await frame();
  }
  throw new Error(`timed out waiting for ${cond}`);
}
/** until she has finished speaking and the showroom is idle, then `settle` seconds */
async function untilQuiet(settle = 0.8) {
  let quiet = 0;
  for (let i = 0; i < 120 * FPS; i++) {
    const q = await page.evaluate(() => !window.__showroom.getState().busy && !window.__salon?.getState().speech);
    quiet = q ? quiet + 1 : 0;
    if (quiet >= 0.7 * FPS) return hold(settle);
    await frame();
  }
  throw new Error("she never went quiet");
}

// --- a person using the site, in film time ---------------------------------------------

let pointer = { x: VIEW.width * 0.72, y: VIEW.height * 0.86 };
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
async function moveTo(x, y, sec = 0.8) {
  const from = { ...pointer };
  const n = Math.max(6, Math.round(sec * FPS));
  const bend = Math.min(50, Math.hypot(x - from.x, y - from.y) * 0.12);
  for (let i = 1; i <= n; i++) {
    const e = ease(i / n);
    await page.mouse.move(from.x + (x - from.x) * e, from.y + (y - from.y) * e - Math.sin(Math.PI * e) * bend);
    await frame();
  }
  pointer = { x, y };
}
async function centre(selector) {
  const box = await (await page.waitForSelector(selector, { visible: true, timeout: 30_000 })).boundingBox();
  return { x: box.x + box.width * 0.5, y: box.y + box.height / 2 };
}
async function click(selector, sec = 0.8) {
  const { x, y } = await centre(selector);
  await moveTo(x, y, sec);
  await hold(0.12);
  await page.mouse.down();
  await frame();
  await frame();
  await page.mouse.up();
}
async function type(text) {
  for (const ch of text) {
    await page.keyboard.type(ch);
    await hold(ch === " " ? 0.08 + Math.random() * 0.05 : 0.035 + Math.random() * 0.03);
  }
}
async function drag(fromX, fromY, dx, sec = 1.6) {
  await moveTo(fromX, fromY, 0.7);
  await page.mouse.down();
  const n = Math.round(sec * FPS);
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    await page.mouse.move(fromX + dx * (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2), fromY + Math.sin(Math.PI * t) * 10);
    await frame();
  }
  await page.mouse.up();
  pointer = { x: fromX + dx, y: fromY };
}
const caption = (text, kicker = "") => (TUTORIAL ? Promise.resolve() : page.evaluate((t, k) => window.__v.caption(t, k), text, kicker));
const cursor = (on) => page.evaluate((o) => window.__v.cursor(o), on);
const INPUT = 'input[aria-label="Message your jewellery consultant"]';

// the speech models have per-minute quotas: space the questions out in real time (free in film time)
const PACE_MS = Number(process.env.PACE ?? 40_000);
let lastAsk = 0;
export const silentTurns = [];

async function ask(text, settle = 0.9, clearCaption = false) {
  const wait = lastAsk + PACE_MS - Date.now();
  if (lastAsk && wait > 0) await sleep(wait);
  lastAsk = Date.now();
  const voiced = await page.evaluate(() => window.__vt.voiceCount());
  await cursor(true);
  await click(INPUT, 0.7);
  await hold(0.2);
  await type(text);
  await hold(0.4);
  await page.keyboard.press("Enter");
  await hold(0.25);
  await cursor(false);
  // a caption must not ride onto the next page
  if (clearCaption) await caption("");
  await hold(0.45); // she considers it
  // While the model thinks, the film's clock stands still: no frames are taken until its first
  // word or action arrives, however long that takes in real time. On screen: a breath of thought.
  const deadline = Date.now() + 180_000;
  while (Date.now() < deadline) {
    const answered = await page.evaluate(() => {
      const last = window.__showroom.getState().chat.at(-1);
      return !!last && last.role === "assistant" && (!!last.text || last.actions.length > 0 || !last.pending);
    });
    if (answered) break;
    await sleep(120);
  }
  // the room answers (lights, the piece lifting out), then the film waits for her voice the same way
  await hold(1.5);
  while (Date.now() < deadline) {
    if (await page.evaluate(() => !!window.__salon?.getState().speech || !window.__showroom.getState().busy)) break;
    await sleep(120);
  }
  await untilQuiet(settle);
  if ((await page.evaluate(() => window.__vt.voiceCount())) === voiced) {
    silentTurns.push(text);
    console.log(`⚠ no voice for "${text}"`);
  }
}

// --- capture -------------------------------------------------------------------------

async function capture(name, scene) {
  const dir = join(WORK, "clips", name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const vt0 = await page.evaluate(() => window.__vt.now());
  clip = { dir, n: 0, writes: [], ff: null };
  if (TUTORIAL) {
    clip.ff = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "image2pipe", "-framerate", String(FPS), "-i", "-",
      "-vf", "scale=in_range=pc:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p",
      "-c:v", "libx264", "-preset", "medium", "-crf", "16", "-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
      join(WORK, "clips", `${name}.mp4`)], { stdio: ["pipe", "inherit", "inherit"] });
  }
  const cues = {};
  const t0 = Date.now();
  console.log(`● ${name}`);
  await scene((label) => (cues[label] = clip.n / FPS));
  const { n, writes, ff } = clip;
  clip = null;
  await Promise.all(writes);
  if (ff) {
    ff.stdin.end();
    await new Promise((r) => ff.on("close", r));
  }
  const voice = await page.evaluate((from) => window.__vt.voice(from), vt0);
  writeFileSync(join(dir, "voice.json"), JSON.stringify(voice));
  writeFileSync(join(dir, "clip.json"), JSON.stringify({ fps: FPS, frames: n, cues }));
  console.log(`■ ${name}: ${n} frames (${(n / FPS).toFixed(1)} s of film in ${((Date.now() - t0) / 1000).toFixed(0)} s), ${voice.length} voice buffers`);
  return name !== ONLY;
}

// --- the scenes ----------------------------------------------------------------------

/** The doors, the walk in, her bow and greeting. */
async function arrival(cue) {
  await hold(4.5);
  cue("enter");
  await page.$eval('[data-testid="enter-salon"]', (b) => b.click());
  await until(() => !!window.__salon?.getState().speech, 30);
  cue("greeting");
  if (VERTICAL) await caption("An AI consultant in a 3D salon", "Aurelle");
  await untilQuiet(0.7);
  if (VERTICAL) await caption("");
}

async function turns(list) {
  for (const [q, text, kicker] of list) {
    // on a phone the product card has the top of the screen: her own words carry the story
    if (!VERTICAL) await caption(text, kicker);
    await ask(q);
  }
}

async function hands() {
  await caption("Or turn it in your own hands", "Inspect");
  await cursor(true);
  await drag(VIEW.width * 0.4, VIEW.height * 0.5, VIEW.width * 0.24, 1.8);
  await hold(0.5);
  await drag(VIEW.width * 0.62, VIEW.height * 0.48, -VIEW.width * 0.16, 1.4);
  await cursor(false);
  await hold(1.2);
}

const WIDE = {
  arrival,
  discover: () =>
    turns([
      ["I'm looking for a gold necklace for my wife.", "Ask in your own words", "Discover"],
      ["Can you zoom into the pendant?", "She moves the room for you", "The camera"],
    ]),
  diamonds: () =>
    turns([
      ["Do you have something with diamonds?", "Every piece and price comes from the catalogue", "Grounded"],
      ["Show me both together.", "Side by side, turning together", "Compare"],
      ["Change the Célestine to rose gold.", "Metals change live, with their price", "Variants"],
    ]).then(hands),
  checkout: async () => {
    await caption("She fills the bag", "Cart");
    await ask("Add the Célestine to my bag.");
    await caption("and opens checkout. Payment stays with you.", "Checkout");
    await ask("I'm ready to buy.", 2.2, true);
    await hold(1);
  },
};
/** The bug from chapter 6, rebuilt for the camera: the reply that claimed a compare that never ran. Labelled on screen. */
async function bug() {
  await page.evaluate(() => {
    const salon = window.__salon.getState();
    salon.setCompare(null);
    salon.present({ slug: "celestine-necklace", metal: "white" });
    window.__showroom.getState().setChat((c) => [
      ...c,
      { id: "bug-q", role: "user", text: "Show me both together.", actions: [] },
      { id: "bug-a", role: "assistant", text: "Here they are, side by side: the gold sunburst of the Aurora and the brilliant halo of the Célestine.", actions: [] },
    ]);
    const tag = document.createElement("div");
    tag.textContent = "RECONSTRUCTION OF A REAL BUG";
    tag.style.cssText = "position:fixed;left:24px;top:96px;z-index:2147483646;font:600 11px/1 system-ui;letter-spacing:.2em;color:#fff;background:#b3261e;padding:8px 12px;border-radius:4px";
    document.body.appendChild(tag);
  });
  await hold(7);
  await page.evaluate(() => document.querySelectorAll("div").forEach((d) => d.textContent === "RECONSTRUCTION OF A REAL BUG" && d.remove()));
}

const TUTOR = {
  arrival,
  necklace: () => turns([["I'm looking for a gold necklace for my wife.", "", ""]]),
  pendant: () => turns([["Can you zoom into the pendant?", "", ""]]),
  diamonds: () => turns([["Do you have something with diamonds?", "", ""]]),
  bug,
  compare: () => turns([["Show me both together.", "", ""]]),
  rose: () => turns([["Change the Célestine to rose gold.", "", ""]]).then(hands),
  bag: () => turns([["Add the Célestine to my bag.", "", ""]]),
  checkout: async () => {
    await ask("I'm ready to buy.", 2.2, true);
    await hold(1.5);
  },
};

const TALL = {
  arrival,
  discover: () =>
    turns([
      ["A gold necklace for my wife?", "Ask in your own words", "Discover"],
      ["Something with diamonds?", "Every piece comes from the catalogue", "Grounded"],
    ]),
  compare: async () => {
    await turns([["Show me both together.", "Side by side", "Compare"]]);
    await caption("");
    await hold(0.8);
  },
};

await serve();
const browser = await puppeteer.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  args: [
    `--window-size=${VIEW.width},${VIEW.height}`,
    `--force-device-scale-factor=${VIEW.deviceScaleFactor}`,
    "--hide-scrollbars",
    "--force-color-profile=srgb",
    "--use-angle=metal",
    "--enable-gpu",
    "--ignore-gpu-blocklist",
    "--autoplay-policy=no-user-gesture-required",
  ],
  defaultViewport: VIEW,
});
try {
  page = await browser.newPage();
  page.on("pageerror", (e) => console.log("[pageerror]", e.message));
  page.on("console", (m) => m.type() === "error" && console.log("[console]", m.text().slice(0, 160)));
  cdp = await page.createCDPSession();
  await page.evaluateOnNewDocument(virtualClock);
  await page.evaluateOnNewDocument(overlay, VERTICAL, RENDER);
  await page.goto(`${SITE}/`, { waitUntil: "load", timeout: 120_000 });
  await page.waitForSelector('[data-testid="enter-salon"]:not([disabled])', { timeout: 120_000 });
  await sleep(2500); // shaders compiled, the gate settled, still on real time
  await page.evaluate(() => window.__vt.takeOver());
  for (const [name, scene] of Object.entries(TUTORIAL ? TUTOR : VERTICAL ? TALL : WIDE)) {
    if (!(await capture(name, scene))) break;
  }
} finally {
  await browser.close();
  stopServer();
}
