// Consultant lab: screenshot /lab with given animation layers switched off.
// usage: node scripts/lab.mjs out.png '{"arms":false}' [extra js]
import puppeteer from "puppeteer-core";

const [out, layers = "{}", js = ""] = process.argv.slice(2);
const b = await puppeteer.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: "new",
  args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--window-size=1200,900"],
  defaultViewport: { width: 1200, height: 900, deviceScaleFactor: Number(process.env.DPR ?? 1) },
});
const p = await b.newPage();
p.on("pageerror", (e) => console.log("[pageerror]", e.message));
await p.evaluateOnNewDocument((l) => {
  window.__layers = JSON.parse(l);
  window.__labHideUI = true;
}, layers);
await p.goto((process.env.URL ?? "http://localhost:5800") + (process.env.PAGE ?? "/lab"), { waitUntil: "networkidle2" });
await new Promise((r) => setTimeout(r, Number(process.env.WAIT ?? 6000)));
if (js) console.log(JSON.stringify(await p.evaluate(js)));
await new Promise((r) => setTimeout(r, Number(process.env.AFTER ?? 300)));
await p.screenshot({ path: out });
await b.close();
