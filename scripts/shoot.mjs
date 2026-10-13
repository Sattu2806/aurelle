// Screenshots pages with real-GPU WebGL (headless Chrome + Metal); the Browser pane throttles rAF.
// usage: node scripts/shoot.mjs <outDir> <path[@wait]>...   e.g. node scripts/shoot.mjs shots / /products/solene-ring@6000
// env: W/H viewport, URL base, MOBILE=1 for a 390x844 phone
import puppeteer from "puppeteer-core";
import { mkdirSync } from "node:fs";

const [outDir = "shots", ...paths] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const mobile = process.env.MOBILE === "1";
const width = Number(process.env.W ?? (mobile ? 390 : 1512));
const height = Number(process.env.H ?? (mobile ? 844 : 900));
const base = process.env.URL ?? "http://localhost:5800";
const browser = await puppeteer.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: "new",
  args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", `--window-size=${width},${height}`],
  defaultViewport: { width, height, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile },
});
const page = await browser.newPage();
page.on("pageerror", (e) => console.log("[pageerror]", e.message));
page.on("console", (m) => ["error", "warn"].includes(m.type()) && console.log(`[${m.type()}]`, m.text().slice(0, 400)));
let i = 0;
for (const spec of paths.length ? paths : ["/"]) {
  const [path, wait = "5000"] = spec.split("@");
  await page.goto(base + path, { waitUntil: "networkidle2", timeout: 120000 });
  await page.waitForFunction(() => window.__aurelleStage === true, { timeout: 60000 }).catch(() => console.log("no stage flag"));
  await new Promise((r) => setTimeout(r, Number(wait)));
  const name = `${String(i++).padStart(2, "0")}-${path.replace(/[^a-z0-9]+/gi, "_").replace(/^_|_$/g, "") || "home"}${mobile ? "-m" : ""}.png`;
  await page.screenshot({ path: `${outDir}/${name}` });
  console.log("shot", name);
}
await browser.close();
