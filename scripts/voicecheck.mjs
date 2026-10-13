// Her voice end to end in headless Chrome: the greeting clip, a streamed reply, the mouth following it.
// usage: node scripts/voicecheck.mjs "question"
import puppeteer from "puppeteer-core";

const q = process.argv[2] ?? "I'm looking for a gold necklace for my wife";
const b = await puppeteer.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: "new",
  args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--window-size=1512,900", "--autoplay-policy=no-user-gesture-required"],
  defaultViewport: { width: 1512, height: 900 },
});
const p = await b.newPage();
p.on("pageerror", (e) => console.log("[pageerror]", e.message));
p.on("console", (m) => ["error", "warn"].includes(m.type()) && console.log(`[${m.type()}]`, m.text().slice(0, 200)));
await p.goto((process.env.URL ?? "http://localhost:5800") + "/", { waitUntil: "load", timeout: 120000 });
await p.waitForSelector('[data-testid="enter-salon"]:not([disabled])', { timeout: 120000 });
// sample her speech state every 100 ms
await p.evaluate(() => {
  window.__trace = [];
  const t0 = performance.now();
  setInterval(() => {
    const s = window.__salon?.getState().speech;
    window.__trace.push(s ? { t: (performance.now() - t0) / 1000, text: s.text.slice(0, 40), audio: !!s.progress, at: s.progress?.(), level: s.level?.() } : { t: (performance.now() - t0) / 1000 });
  }, 100);
});
await p.click('[data-testid="enter-salon"]');
await new Promise((r) => setTimeout(r, 16000));
const sentAt = await p.evaluate(() => (performance.now()));
await p.click('input[aria-label="Message your jewellery consultant"]');
await p.keyboard.type(q, { delay: 5 });
await p.keyboard.press("Enter");
await new Promise((r) => setTimeout(r, 22000));
const trace = await p.evaluate(() => window.__trace);
let last = "";
for (const s of trace) {
  const key = s.text ? `${s.audio ? "audio" : "synth/lips"} "${s.text}"` : "silent";
  if (key !== last) console.log(`${s.t.toFixed(1)}s  ${key}`);
  last = key;
}
const voiced = trace.filter((s) => s.audio);
const levels = voiced.map((s) => s.level ?? 0);
console.log(`audio samples ${voiced.length}, mean level ${(levels.reduce((a, b) => a + b, 0) / Math.max(1, levels.length)).toFixed(2)}, closed (<0.1) ${((levels.filter((l) => l < 0.1).length / Math.max(1, levels.length)) * 100).toFixed(0)}%`);
void sentAt;
await b.close();
