// End to end: add a piece, fill checkout, confirm the demo payment, land on the order page.
import puppeteer from "puppeteer-core";

const out = process.argv[2] ?? "shots/purchase";
const base = process.env.URL ?? "http://localhost:5800";
const browser = await puppeteer.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: "new",
  args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--window-size=1512,900"],
  defaultViewport: { width: 1512, height: 900 },
});
const page = await browser.newPage();
page.on("pageerror", (e) => console.log("[pageerror]", e.message));
await page.goto(`${base}/products/aurora-necklace?metal=rose`, { waitUntil: "networkidle2" });
await page.click('[data-testid="add-to-bag"]');
await page.waitForFunction(() => window.__showroom.getState().bag.count > 0, { timeout: 15000 });
await page.goto(`${base}/checkout`, { waitUntil: "networkidle2" });
const fill = async (name, value) => {
  await page.click(`input[name="${name}"]`, { clickCount: 3 });
  await page.type(`input[name="${name}"]`, value);
};
await fill("name", "Asha Rao");
await fill("email", "asha@example.com");
await fill("address.line1", "12 Rampart Row, Kala Ghoda");
await fill("address.city", "Mumbai");
await fill("address.state", "Maharashtra");
await fill("address.postcode", "400001");
await page.screenshot({ path: `${out}-1-checkout.png` });
await page.click('[data-testid="pay"]');
await page.waitForFunction(() => location.pathname.startsWith("/checkout/pay/"), { timeout: 30000 });
await page.waitForSelector('[data-testid="confirm-demo-payment"]');
console.log("at", new URL(page.url()).pathname);
await page.screenshot({ path: `${out}-2-pay.png` });
await page.click('[data-testid="confirm-demo-payment"]');
await page.waitForFunction(() => location.pathname.startsWith("/orders/"), { timeout: 30000 });
await new Promise((r) => setTimeout(r, 1500));
console.log("at", new URL(page.url()).pathname + new URL(page.url()).search);
console.log("heading:", await page.$eval("h1", (h) => h.textContent));
console.log("bag after:", await page.evaluate(() => window.__showroom.getState().bag.count));
await page.screenshot({ path: `${out}-3-order.png` });
await browser.close();
