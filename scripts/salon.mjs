// The salon visit end to end: the door, the walk in and greeting, then a conversation.
// usage: node scripts/salon.mjs <outDir> "message" ...   (MOBILE=1 for a phone)
import puppeteer from "puppeteer-core";
import { mkdirSync } from "node:fs";

const [out = "shots/salon", ...turns] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const mobile = process.env.MOBILE === "1";
const width = mobile ? 390 : 1512;
const height = mobile ? 844 : 900;
const b = await puppeteer.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: "new",
  args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", `--window-size=${width},${height}`, "--autoplay-policy=no-user-gesture-required"],
  defaultViewport: { width, height, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile },
});
const p = await b.newPage();
p.on("pageerror", (e) => console.log("[pageerror]", e.message));
p.on("console", (m) => m.type() === "error" && console.log("[error]", m.text().slice(0, 200)));
await p.goto((process.env.URL ?? "http://localhost:5800") + "/", { waitUntil: "networkidle2", timeout: 120000 });
await p.waitForFunction(() => window.__aurelleStage === true, { timeout: 60000 });
await new Promise((r) => setTimeout(r, Number(process.env.LOAD ?? 6000)));
await p.screenshot({ path: `${out}/0-gate${mobile ? "-m" : ""}.png` });
await p.click('[data-testid="enter-salon"]');
await new Promise((r) => setTimeout(r, 2500));
await p.screenshot({ path: `${out}/1-entering${mobile ? "-m" : ""}.png` });
await new Promise((r) => setTimeout(r, 6500));
await p.screenshot({ path: `${out}/2-greeting${mobile ? "-m" : ""}.png` });
let i = 3;
for (const text of turns) {
  await p.click('input[aria-label="Message your jewellery consultant"]');
  await p.keyboard.type(text, { delay: 10 });
  await p.keyboard.press("Enter");
  await new Promise((r) => setTimeout(r, 500));
  await p.waitForFunction(() => !window.__showroom.getState().busy, { timeout: 120000 });
  await new Promise((r) => setTimeout(r, Number(process.env.SETTLE ?? 4200)));
  const st = await p.evaluate(() => {
    const s = window.__showroom.getState();
    const last = s.chat[s.chat.length - 1];
    return { reply: last.text, actions: last.actions.map((a) => a.type + (a.slug ? ":" + a.slug : "") + (a.target ? "=" + a.target : "")).join(", "), provider: last.provider };
  });
  console.log(`> ${text}\n  ${st.reply}\n  [${st.actions}] ${st.provider}`);
  await p.screenshot({ path: `${out}/${i++}${mobile ? "-m" : ""}.png` });
}
await b.close();
