// Plays a conversation through the concierge and screenshots the showroom after each turn.
// usage: node scripts/journey.mjs <outDir> "message" "message" ...
import puppeteer from "puppeteer-core";
import { mkdirSync } from "node:fs";

const [outDir = "shots/journey", ...turns] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const mobile = process.env.MOBILE === "1";
const width = mobile ? 390 : Number(process.env.W ?? 1512);
const height = mobile ? 844 : Number(process.env.H ?? 900);
const browser = await puppeteer.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: "new",
  args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", `--window-size=${width},${height}`],
  defaultViewport: { width, height, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile },
});
const page = await browser.newPage();
page.on("pageerror", (e) => console.log("[pageerror]", e.message));
await page.goto((process.env.URL ?? "http://localhost:5800") + (process.env.START ?? "/"), { waitUntil: "networkidle2", timeout: 120000 });
await page.waitForFunction(() => window.__aurelleStage === true, { timeout: 60000 });
await new Promise((r) => setTimeout(r, 3000));
let i = 0;
for (const text of turns) {
  const t0 = Date.now();
  await page.click('input[aria-label="Message your jewellery consultant"]');
  await page.keyboard.type(text, { delay: 12 });
  await page.keyboard.press("Enter");
  await new Promise((r) => setTimeout(r, 400));
  await page.waitForFunction(() => !window.__showroom.getState().busy, { timeout: 120000 });
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  await new Promise((r) => setTimeout(r, Number(process.env.SETTLE ?? 4500)));
  const st = await page.evaluate(() => {
    const s = window.__showroom.getState();
    const last = s.chat[s.chat.length - 1];
    return { reply: last.text, actions: last.actions.map((a) => a.type + (a.slug ? `:${a.slug}` : "") + (a.op ? `:${a.op}${a.target ? "=" + a.target : ""}` : "") + (a.metal ? `:${a.metal}` : "")), provider: last.provider, path: location.pathname + location.search, stage: s.stage.mode + (s.stage.slug ? ":" + s.stage.slug : "") };
  });
  const name = `${String(i++).padStart(2, "0")}${mobile ? "-m" : ""}.png`;
  await page.screenshot({ path: `${outDir}/${name}` });
  console.log(`\n[${name}] > ${text}  (${secs}s, ${st.provider})\n  ${st.reply}\n  actions: ${st.actions.join(", ") || "-"}\n  at ${st.path} (${st.stage})`);
}
await browser.close();
