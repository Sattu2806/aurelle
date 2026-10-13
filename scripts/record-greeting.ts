/**
 * Records her greeting with the same voice the server speaks replies in, so the first thing a
 * visitor hears plays instantly and costs no quota. Needs GEMINI_API_KEY and ffmpeg.
 *
 *   pnpm voice:greeting            # writes public/voice/greeting.mp3
 *
 * Listen before keeping it: the speech models vary from take to take.
 */
import "dotenv/config";

import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { GREETING } from "../src/lib/concierge-protocol";
import { speak, VOICE_RATE } from "../src/server/voice";

const parts: Buffer[] = [];
for await (const b of speak(GREETING)) parts.push(b);
const pcm = Buffer.concat(parts);
const dir = mkdtempSync(join(tmpdir(), "aurelle-voice-"));
const raw = join(dir, "greeting.pcm");
writeFileSync(raw, pcm);
const secs = pcm.length / 2 / VOICE_RATE;
mkdirSync("public/voice", { recursive: true });
execFileSync("ffmpeg", [
  "-hide_banner", "-loglevel", "error", "-y",
  "-f", "s16le", "-ar", String(VOICE_RATE), "-ac", "1", "-i", raw,
  "-af", `loudnorm=I=-18:TP=-1.5:LRA=11,afade=t=out:st=${Math.max(0, secs - 0.15).toFixed(2)}:d=0.15`,
  "-c:a", "libmp3lame", "-b:a", "96k", "public/voice/greeting.mp3",
]);
console.log(`public/voice/greeting.mp3: ${secs.toFixed(1)} s`);
