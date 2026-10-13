// Records the showroom for the demo film, from the real app (production build).
//
//   node video/record.mjs                 every clip
//   node video/record.mjs --only showroom one clip
//
// Starts its own `next start` on :5810, drives real Chrome, and captures with the
// DevTools screencast: frames arrive when the page repaints, stamped with the time
// they were drawn, so compose.py rebuilds real timing at a constant 30 fps.
// The concierge uses whatever key is in the environment (GEMINI_API_KEY / OPENAI_API_KEY);
// with none, the offline concierge answers. Run `pnpm build` first.
import puppeteer from "puppeteer-core";
import { spawn } from "node:child_process";
import { createWriteStream, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const WORK = join(HERE, ".work");
const argv = process.argv.slice(2);
const ONLY = argv.includes("--only") ? argv[argv.indexOf("--only") + 1] : null;
const WEB = "http://127.0.0.1:5810";
// 1280x720 CSS pixels at 1.5x: laid out at a laptop width, every frame a full 1920x1080
const VIEW = { width: 1280, height: 720, deviceScaleFactor: 1.5 };

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
mkdirSync(WORK, { recursive: true });

const children = [];
function start(name, command, args, env = {}) {
  const child = spawn(command, args, { cwd: ROOT, env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"], detached: true });
  const log = createWriteStream(join(WORK, `${name}.log`));
  child.stdout.pipe(log);
  child.stderr.pipe(log);
  children.push(child);
}
function stopAll() {
  for (const child of children) {
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch {}
  }
}
process.on("exit", stopAll);
process.on("SIGINT", () => process.exit(130));

async function ready(url, timeout = 90_000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    try {
      if ((await fetch(url)).status < 500) return;
    } catch {}
    await sleep(400);
  }
  throw new Error(`${url} never came up, see video/.work/web.log`);
}

// --- drawn on top of the app: a pointer (headless Chrome has none) and captions ----------

function overlay() {
  const install = () => {
    if (document.getElementById("__v_cursor")) return;
    const style = document.createElement("style");
    style.textContent = `
      #__v_cursor { position: fixed; left: 0; top: 0; z-index: 2147483647; pointer-events: none;
        transform: translate(-80px, -80px); will-change: transform; filter: drop-shadow(0 3px 8px rgba(40,26,12,.4)); }
      #__v_ripple { position: fixed; z-index: 2147483646; pointer-events: none; width: 38px; height: 38px;
        margin: -19px 0 0 -19px; border-radius: 50%; border: 2px solid #9c7a3c; opacity: 0; }
      #__v_ripple.go { animation: __v_ripple .55s cubic-bezier(.2,.7,.3,1); }
      @keyframes __v_ripple { from { opacity: .9; transform: scale(.25); } to { opacity: 0; transform: scale(1.35); } }
      #__v_caption { position: fixed; left: 50%; top: 88px; z-index: 2147483645; pointer-events: none;
        transform: translate(-50%, -10px); opacity: 0; transition: opacity .45s ease, transform .45s cubic-bezier(.2,.7,.3,1);
        display: flex; align-items: center; gap: 14px; padding: 11px 20px 11px 16px; border-radius: 999px;
        background: rgba(27,23,20,.86); box-shadow: 0 18px 50px -18px rgba(27,23,20,.6);
        font-family: var(--font-jost), system-ui; font-size: 15px; letter-spacing: .01em; color: #f6f0e7; white-space: nowrap; }
      #__v_caption.on { opacity: 1; transform: translate(-50%, 0); }
      #__v_caption .k { font-size: 10px; letter-spacing: .24em; text-transform: uppercase; color: #c6a56b;
        padding-right: 14px; border-right: 1px solid rgba(255,255,255,.16); }
      #__v_caption .k:empty { display: none; }
      nextjs-portal { display: none !important; }
    `;
    document.head.appendChild(style);
    const cursor = document.createElement("div");
    cursor.id = "__v_cursor";
    cursor.innerHTML = `<svg width="24" height="30" viewBox="0 0 24 30"><path d="M2 2 L2 24 L8 18.5 L12.2 27.5 L16 25.8 L11.9 17 L20 17 Z" fill="#fff" stroke="#1b1714" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
    const ripple = document.createElement("div");
    ripple.id = "__v_ripple";
    const caption = document.createElement("div");
    caption.id = "__v_caption";
    caption.innerHTML = `<span class="k"></span><span class="t"></span>`;
    document.body.append(caption, ripple, cursor);
    const at = window.__v_at || { x: -80, y: -80 };
    cursor.style.transform = `translate(${at.x}px, ${at.y}px)`;
    document.addEventListener("mousemove", (e) => {
      window.__v_at = { x: e.clientX, y: e.clientY };
      cursor.style.transform = `translate(${e.clientX - 2}px, ${e.clientY - 2}px)`;
    }, true);
    document.addEventListener("mousedown", (e) => {
      ripple.style.left = `${e.clientX}px`;
      ripple.style.top = `${e.clientY}px`;
      ripple.classList.remove("go");
      void ripple.offsetWidth;
      ripple.classList.add("go");
    }, true);
    let swap = Promise.resolve();
    window.__v = {
      caption(text, kicker = "") {
        swap = swap.then(async () => {
          if (caption.classList.contains("on")) {
            caption.classList.remove("on");
            await new Promise((r) => setTimeout(r, 420));
          }
          caption.querySelector(".k").textContent = kicker;
          caption.querySelector(".t").textContent = text;
          if (text) caption.classList.add("on");
        });
        return swap;
      },
      scrollTo(y, ms) {
        const from = window.scrollY;
        const to = Math.max(0, Math.min(y, document.documentElement.scrollHeight - innerHeight));
        const began = performance.now();
        return new Promise((resolve) => {
          const step = (now) => {
            const t = Math.min(1, (now - began) / ms);
            const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
            window.scrollTo({ top: from + (to - from) * e, behavior: "instant" });
            if (t < 1) requestAnimationFrame(step);
            else resolve();
          };
          requestAnimationFrame(step);
        });
      },
    };
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", install);
  else install();
}

// --- a person using the site -----------------------------------------------------------

let pointer = { x: 1000, y: 600 };
async function moveTo(page, x, y, ms = 800) {
  const from = { ...pointer };
  const steps = Math.max(10, Math.round(ms / 16));
  const bend = Math.min(60, Math.hypot(x - from.x, y - from.y) * 0.12);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    await page.mouse.move(from.x + (x - from.x) * e, from.y + (y - from.y) * e - Math.sin(Math.PI * e) * bend);
    await sleep(14);
  }
  pointer = { x, y };
}
async function centre(page, selector) {
  const handle = await page.waitForSelector(selector, { visible: true, timeout: 20_000 });
  const box = await handle.boundingBox();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}
async function click(page, selector, ms = 800) {
  const { x, y } = await centre(page, selector);
  await moveTo(page, x, y, ms);
  await sleep(140);
  await page.mouse.down();
  await sleep(90);
  await page.mouse.up();
}
async function type(page, text) {
  for (const ch of text) {
    await page.keyboard.type(ch);
    await sleep(ch === " " ? 85 + Math.random() * 60 : 34 + Math.random() * 40);
  }
}
async function drag(page, fromX, fromY, dx, ms = 1600) {
  await moveTo(page, fromX, fromY, 700);
  await page.mouse.down();
  const steps = Math.round(ms / 16);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    await page.mouse.move(fromX + dx * e, fromY + Math.sin(Math.PI * t) * 12);
    await sleep(16);
  }
  await page.mouse.up();
  pointer = { x: fromX + dx, y: fromY };
}
const caption = (page, text, kicker) => page.evaluate((t, k) => window.__v.caption(t, k), text, kicker ?? "");
const INPUT = 'input[aria-label="Message your jewellery consultant"]';

/** Ask the concierge and wait until it has finished speaking and the showroom has caught up. */
async function ask(page, text, settle = 2600) {
  await click(page, INPUT, 700);
  await sleep(200);
  await type(page, text);
  await sleep(350);
  await page.keyboard.press("Enter");
  await sleep(500);
  await page.waitForFunction(() => !window.__showroom.getState().busy, { timeout: 90_000 });
  await sleep(settle);
}

// --- capture -------------------------------------------------------------------------

async function capture(page, name, scene) {
  const dir = join(WORK, "clips", name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const cdp = await page.createCDPSession();
  const frames = [];
  const writes = [];
  cdp.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
    cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
    const file = `${String(frames.length).padStart(6, "0")}.jpg`;
    frames.push({ file, t: metadata.timestamp });
    writes.push(writeFile(join(dir, file), Buffer.from(data, "base64")));
  });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: 1920, maxHeight: 1080 });
  const began = Date.now() / 1000;
  console.log(`● recording ${name}`);
  await scene();
  const ended = Date.now() / 1000;
  await cdp.send("Page.stopScreencast");
  await Promise.all(writes);
  await cdp.detach();
  writeFileSync(join(dir, "frames.json"), JSON.stringify({ began, ended, marks: {}, frames }));
  console.log(`■ ${name}: ${frames.length} frames over ${(ended - began).toFixed(1)}s`);
}

// --- the scenes ----------------------------------------------------------------------

async function showroom(page) {
  await page.goto(`${WEB}/`, { waitUntil: "networkidle0" });
  await page.waitForFunction(() => window.__aurelleStage === true);
  await sleep(4000); // models preloaded, greeting in
  await capture(page, "showroom", async () => {
    await caption(page, "A jewellery salon run by an AI consultant", "Aurelle");
    await sleep(3800);
    await caption(page, "Ask in your own words", "Discover");
    await ask(page, "I'm looking for a gold necklace for my wife.", 3400);
    await caption(page, "It filtered the catalogue, then brought its pick onto the 3D stage", "Tool calls");
    await sleep(2600);
    await caption(page, "It steers the camera, too", "3D");
    await ask(page, "Can you zoom into the pendant?", 3000);
    await caption(page, "Every piece and price comes from the database", "Grounded");
    await ask(page, "Do you have something with diamonds?", 3200);
    await caption(page, "Side by side: one camera turns both pieces", "Compare");
    await ask(page, "Show me both together.", 4200);
    await caption(page, "Metals change live", "Variants");
    await ask(page, "Change the Célestine to rose gold.", 3200);
    await caption(page, "Or turn it in your own hands", "Inspect");
    await drag(page, 470, 380, 260, 1700);
    await sleep(1600);
    await caption(page, "It fills the bag", "Cart");
    await ask(page, "Add this to my bag.", 2600);
    await caption(page, "and opens checkout. Paying stays with the customer.", "Checkout");
    await ask(page, "I'm ready to buy.", 3600);
    await caption(page, "");
    await sleep(600);
  });
}

async function salon(page) {
  await page.goto(`${WEB}/salon`, { waitUntil: "networkidle0" });
  await sleep(1500);
  await capture(page, "salon", async () => {
    await caption(page, "Every turn is logged: the question, the tools it ran, how long it took", "Observability");
    await sleep(2000);
    await page.evaluate(() => window.__v.scrollTo(380, 2200));
    await sleep(4200);
    await caption(page, "");
    await sleep(500);
  });
}

const SCENES = { showroom, salon };

start("web", "npx", ["next", "start", "-p", "5810", "-H", "127.0.0.1"]);
await ready(`${WEB}/`);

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
  ],
  defaultViewport: VIEW,
});
try {
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.log("[pageerror]", e.message));
  await page.evaluateOnNewDocument(overlay);
  for (const [name, scene] of Object.entries(SCENES)) if (!ONLY || ONLY === name) await scene(page);
} finally {
  await browser.close();
  stopAll();
}
