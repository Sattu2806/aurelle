// Renders the title cards in cards.html to frames on a virtual clock: every animation is
// paused and seeked to each frame's time, so slow screenshots never make a card stutter.
//   node video/cards.mjs [scene]
import puppeteer from "puppeteer-core";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, ".work", "cards");
const FPS = 30;
export const SCENES = { hook: 4.2, title: 5.4, how: 9.5, outro: 5.2 };

const only = process.argv[2];
const browser = await puppeteer.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  args: ["--window-size=1280,720", "--force-device-scale-factor=1.5", "--hide-scrollbars", "--force-color-profile=srgb"],
  defaultViewport: { width: 1280, height: 720, deviceScaleFactor: 1.5 },
});
try {
  const page = await browser.newPage();
  const base = pathToFileURL(join(HERE, "cards.html")).href;
  for (const [name, seconds] of Object.entries(SCENES)) {
    if (only && only !== name) continue;
    await page.goto(`${base}?${name}#${name}`, { waitUntil: "networkidle0" });
    await page.evaluate(async () => {
      await Promise.all([
        document.fonts.load('400 60px "Cormorant Garamond"'),
        document.fonts.load('italic 400 60px "Cormorant Garamond"'),
        document.fonts.load('500 16px "Jost"'),
      ]);
      await document.fonts.ready;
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
