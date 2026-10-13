// Debug helper: open a page, wait, then evaluate JS snippets and print the results.
// usage: node scripts/probe.mjs <path> "<js>" ...
import puppeteer from "puppeteer-core";

const [path = "/", ...snippets] = process.argv.slice(2);
const browser = await puppeteer.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: "new",
  args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--window-size=1512,900"],
  defaultViewport: { width: 1512, height: 900 },
});
const page = await browser.newPage();
page.on("pageerror", (e) => console.log("[pageerror]", e.message));
page.on("console", (m) => console.log(`[${m.type()}]`, m.text().slice(0, 300)));
await page.goto((process.env.URL ?? "http://localhost:5800") + path, { waitUntil: "networkidle2", timeout: 120000 });
await new Promise((r) => setTimeout(r, Number(process.env.WAIT ?? 6000)));
for (const js of snippets) {
  try {
    console.log(">", js.slice(0, 80), "\n", JSON.stringify(await page.evaluate(js), null, 1)?.slice(0, 3000));
  } catch (e) {
    console.log("!", e.message);
  }
}
if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
await browser.close();
