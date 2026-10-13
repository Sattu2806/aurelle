// Frame-time probe for the salon: uncapped frame rate, Retina pixel ratio, three states.
// usage: LEVEL=2 node scripts/perf.mjs   (LEVEL pins a quality level from Salon.tsx; unset, the governor adapts)
import puppeteer from "puppeteer-core";

const query = process.argv[2] ?? "";
const base = process.env.URL ?? "http://localhost:5800";
const dpr = Number(process.env.DPR ?? 2);
const b = await puppeteer.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: "new",
  args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--disable-gpu-vsync", "--disable-frame-rate-limit", "--window-size=1512,900", "--autoplay-policy=no-user-gesture-required"],
  defaultViewport: { width: 1512, height: 900, deviceScaleFactor: dpr },
});
const p = await b.newPage();
p.on("pageerror", (e) => console.log("[pageerror]", e.message));
await p.evaluateOnNewDocument((q) => q !== undefined && (window.__quality = q), process.env.LEVEL ? Number(process.env.LEVEL) : undefined);
await p.goto(`${base}/${query ? "?" + query : ""}`, { waitUntil: "load", timeout: 120000 });
await p.waitForFunction(() => window.__aurelleStage === true, { timeout: 60000 });
await p.waitForSelector('[data-testid="enter-salon"]:not([disabled])', { timeout: 120000 });
await new Promise((r) => setTimeout(r, 3000));

const measure = (label) =>
  p.evaluate(async (label) => {
    const times = [];
    let last = performance.now();
    await new Promise((res) => {
      const end = last + 4000;
      const f = (now) => {
        times.push(now - last);
        last = now;
        if (now < end) requestAnimationFrame(f);
        else res();
      };
      requestAnimationFrame(f);
    });
    times.shift();
    times.sort((a, b) => a - b);
    const avg = times.reduce((a, b) => a + b, 0) / times.length;
    const info = window.__r3f?.get?.().gl.info.render;
    return `${label.padEnd(9)} ${(1000 / avg).toFixed(0).padStart(4)} fps  avg ${avg.toFixed(1)}ms  p95 ${times[Math.floor(times.length * 0.95)].toFixed(1)}ms  calls ${info?.calls} tris ${info?.triangles}`;
  }, label);

console.log(`[${query || "baseline"}] dpr ${dpr}`);
console.log(await measure("gate"));
await p.click('[data-testid="enter-salon"]');
await new Promise((r) => setTimeout(r, 11000));
console.log(await measure("greeting"));
await p.click('input[aria-label="Message your jewellery consultant"]');
await p.keyboard.type("a gold necklace for my wife", { delay: 5 });
await p.keyboard.press("Enter");
await p.waitForFunction(() => window.__showroom.getState().busy === false && window.__showroom.getState().chat.length > 2, { timeout: 60000 });
await new Promise((r) => setTimeout(r, 5000));
console.log(await measure("loupe"));
await b.close();
