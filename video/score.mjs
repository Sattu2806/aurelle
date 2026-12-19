// Renders the score (score.html) for a timeline compose.py wrote: node video/score.mjs <plan.json> <out.wav>
import puppeteer from "puppeteer-core";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const [planPath, out] = process.argv.slice(2);
const plan = JSON.parse(readFileSync(planPath, "utf8"));
const browser = await puppeteer.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true, protocolTimeout: 900_000 });
try {
  const page = await browser.newPage();
  await page.goto(pathToFileURL(join(HERE, "score.html")).href);
  const wav = await page.evaluate((p) => window.render(p), plan);
  writeFileSync(out, Buffer.from(wav, "base64"));
  console.log(`♪ ${out}: ${plan.seconds.toFixed(1)} s, ${plan.cues.length} cues`);
} finally {
  await browser.close();
}
