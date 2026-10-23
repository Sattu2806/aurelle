// Renders the title cards in cards.html to frames on a virtual clock: every animation is
// paused and seeked to each frame's time, so slow screenshots never make a card stutter.
//   node video/cards.mjs [--vertical] [scene]
import puppeteer from "puppeteer-core";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const VERTICAL = argv.includes("--vertical");
const only = argv.find((a) => !a.startsWith("--"));
const OUT = join(HERE, ".work", VERTICAL ? "vertical" : "wide", "cards");
const FPS = 30;
export const SCENES = { open: 6.2, craft: 11.4, how: 9.6, outro: 7 };
const VIEW = VERTICAL ? { width: 432, height: 768, deviceScaleFactor: 2.5 } : { width: 1280, height: 720, deviceScaleFactor: 1.5 };

const browser = await puppeteer.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  args: [`--window-size=${VIEW.width},${VIEW.height}`, `--force-device-scale-factor=${VIEW.deviceScaleFactor}`, "--hide-scrollbars", "--force-color-profile=srgb", "--allow-file-access-from-files"],
  defaultViewport: VIEW,
});
try {
  const page = await browser.newPage();
  const base = pathToFileURL(join(HERE, "cards.html")).href;
  for (const [name, seconds] of Object.entries(SCENES)) {
    if (only && only !== name) continue;
    await page.goto(`${base}?scene=${name}${VERTICAL ? "&v" : ""}`, { waitUntil: "networkidle0" });
    await page.evaluate(async () => {
      await Promise.all([
        document.fonts.load('300 60px "Cormorant Garamond"'),
        document.fonts.load('italic 300 60px "Cormorant Garamond"'),
        document.fonts.load('400 60px "Cormorant Garamond"'),
        document.fonts.load('500 16px "Jost"'),
        document.fonts.load('300 16px "Jost"'),
      ]);
      await document.fonts.ready;
      await Promise.all([...document.images].map((i) => i.decode().catch(() => {})));
      for (const a of document.getAnimations()) a.pause();
    });
    const dir = join(OUT, name);
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    const frames = Math.round(seconds * FPS);
    for (let f = 0; f < frames; f++) {
      await page.evaluate((t) => {
        for (const a of document.getAnimations()) a.currentTime = t * 1000;
      }, f / FPS);
      writeFileSync(join(dir, `${String(f).padStart(6, "0")}.jpg`), await page.screenshot({ type: "jpeg", quality: 95 }));
    }
    console.log(`■ ${name}: ${frames} frames`);
  }
} finally {
  await browser.close();
}
