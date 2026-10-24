// Renders thumb.html to out/aurelle-thumbnail.jpg (1280x720, YouTube's size, under 2 MB)
import puppeteer from "puppeteer-core";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const b = await puppeteer.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true, args: ["--allow-file-access-from-files", "--force-color-profile=srgb"] });
try {
  const p = await b.newPage();
  await p.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
  await p.goto(pathToFileURL(join(HERE, "thumb.html")).href, { waitUntil: "networkidle0" });
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: join(HERE, "out", "aurelle-thumbnail.jpg"), type: "jpeg", quality: 92 });
} finally {
  await b.close();
}
