import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { BEATS, WPM } from "./beats.mjs";

// once the voiceover is recorded, align.mjs writes each beat's real length here
const TIMED = join(dirname(fileURLToPath(import.meta.url)), "..", ".work", "tutorial", "timing.json");
const timed = existsSync(TIMED) ? JSON.parse(readFileSync(TIMED, "utf8")) : null;

/** How long a beat runs: as timed to the voiceover, else its words at WPM plus a breath (≥ 3 s). */
export function seconds(b) {
  const i = BEATS.indexOf(b);
  if (timed && i >= 0) return timed[i];
  const words = b.say.trim() ? b.say.trim().split(/\s+/).length : 0;
  return Math.max(b.min ?? 3, words ? (words / WPM) * 60 + 0.9 : 0);
}
