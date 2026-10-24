// A clean still of the salon for the thumbnail: no site UI, supersampled.
//   node video/still.mjs <out.png> [slug] [gesture]
import puppeteer from "puppeteer-core";

const [out = "video/.work/still.png", slug = "aurora-necklace", gesture = "welcome"] = process.argv.slice(2);
const SITE = process.env.URL ?? "https://aurelle.sattu.world";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await puppeteer.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--window-size=1280,720", "--force-device-scale-factor=2", "--hide-scrollbars", "--force-color-profile=srgb", "--autoplay-policy=no-user-gesture-required"],
  defaultViewport: { width: 1280, height: 720, deviceScaleFactor: 2 },
});
try {
  const p = await b.newPage();
  await p.evaluateOnNewDocument(() => (window.__quality = { dpr: 2, msaa: 4 }));
  await p.goto(`${SITE}/`, { waitUntil: "load", timeout: 120000 });
  await p.waitForSelector('[data-testid="enter-salon"]:not([disabled])', { timeout: 120000 });
  await sleep(1500);
  await p.$eval('[data-testid="enter-salon"]', (e) => e.click());
  await sleep(9500);
  await p.evaluate((s) => {
    const salon = window.__salon.getState();
    salon.setVoice(false);
    if (s !== "none") salon.present({ slug: s, metal: s === "celestine-necklace" ? "white" : "yellow" });
  }, slug);
  await sleep(3500);
  if (gesture !== "none") await p.evaluate((g) => window.__salon.getState().gestureNow(g), gesture);
  await sleep(1300);
  await p.addStyleTag({ content: "body * { visibility: hidden !important; } canvas { visibility: visible !important; }" });
  await sleep(300);
  await p.screenshot({ path: out });
  console.log("still", out);
} finally {
  await b.close();
}
