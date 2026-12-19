// Times every beat to the recorded voiceover: each spoken beat starts where its first words
// are heard (from a word-timed transcript) and runs until the next one starts. Beats with no
// words take time from their neighbours: a chapter card the first 2.5 s of the chapter's first
// spoken beat, a wordless footage shot the last part of the beat before it.
// Writes .work/tutorial/timing.json, which timing.mjs then uses instead of the words-per-minute guess.
//   node video/tutorial/align.mjs <words.json> <voiceover seconds>
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { BEATS } from "./beats.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const [wordsPath, total] = [process.argv[2], Number(process.argv[3])];
const words = JSON.parse(readFileSync(wordsPath, "utf8"));
const norm = (w) => w.toLowerCase().replace(/[^a-z0-9]/g, "");
const heard = words.map((w) => norm(w.w));

/** Where the beat's opening words are heard, searching forward from `from`. */
function find(say, from) {
  const want = say.split(/\s+/).map(norm).filter(Boolean).slice(0, 8);
  let best = { score: 0, at: -1 };
  for (let i = from; i < Math.min(heard.length, from + 400); i++) {
    let score = 0;
    for (let k = 0; k < want.length; k++) if (heard.slice(i, i + want.length + 2).includes(want[k])) score++;
    // the first word matching counts double: it pins the start
    if (heard[i] === want[0]) score += 2;
    if (score > best.score) best = { score, at: i };
  }
  return best.score >= Math.min(4, want.length) ? best.at : -1;
}

const starts = new Array(BEATS.length).fill(null);
let cursor = 0;
for (const [i, b] of BEATS.entries()) {
  if (!b.say.trim()) continue;
  const at = find(b.say, cursor);
  if (at < 0) {
    console.warn(`⚠ beat ${i} not found: "${b.say.slice(0, 50)}…"`);
    continue;
  }
  starts[i] = i === 0 ? 0 : Math.max(0, words[at].s - 0.25);
  cursor = at + 1;
}
// unmatched spoken beats: split the gap between their neighbours
for (let i = 0; i < BEATS.length; i++) {
  if (!BEATS[i].say.trim() || starts[i] !== null) continue;
  let a = i - 1; while (a >= 0 && starts[a] === null) a--;
  let z = i + 1; while (z < BEATS.length && starts[z] === null) z++;
  const t0 = a >= 0 ? starts[a] : 0, t1 = z < BEATS.length ? starts[z] : total;
  starts[i] = t0 + (t1 - t0) / 2;
}
// wordless beats borrow time
const secs = new Array(BEATS.length).fill(0);
const spoken = BEATS.map((b, i) => (b.say.trim() ? i : -1)).filter((i) => i >= 0);
for (const [k, i] of spoken.entries()) {
  const end = k + 1 < spoken.length ? starts[spoken[k + 1]] : total;
  secs[i] = end - starts[i];
}
for (let i = 0; i < BEATS.length; i++) {
  if (BEATS[i].say.trim()) continue;
  if (BEATS[i].shot.type === "chapter") {
    const next = spoken.find((j) => j > i);
    const take = Math.min(2.5, secs[next] * 0.4);
    secs[i] = take;
    secs[next] -= take;
  } else {
    const prev = [...spoken].reverse().find((j) => j < i);
    const take = Math.min(BEATS[i].min ?? 4, secs[prev] * 0.45);
    secs[i] = take;
    secs[prev] -= take;
  }
}
const out = join(HERE, "..", ".work", "tutorial", "timing.json");
writeFileSync(out, JSON.stringify(secs.map((s) => Math.round(s * 1000) / 1000)));
console.log(`${out}: ${secs.reduce((a, b) => a + b, 0).toFixed(1)} s over ${BEATS.length} beats`);
