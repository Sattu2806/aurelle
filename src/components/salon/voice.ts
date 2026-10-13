"use client";

import { GREETING } from "@/lib/concierge-protocol";
import { useSalon } from "@/store/salon";

import { visemeTimeline } from "./visemes";

/**
 * The consultant's voice.
 *
 * Her replies are spoken by the server (Gemini's speech models) and stream in with the text as
 * 16-bit PCM; they play here through WebAudio, and the mouth follows the audio itself: the
 * viseme timeline is stretched to the real length of the clip and gated by its loudness, so
 * her lips close in every pause. The greeting is a pre-recorded clip of the same voice.
 *
 * When the server has no voice (no key, quota spent) the browser's own speech synthesis
 * takes over, with a woman's voice chosen from what the system offers. Browsers only allow
 * sound after a click, so the salon's "Enter" button is what switches it on.
 */

const CLIPS: Record<string, string> = { [GREETING]: "/voice/greeting.mp3" };

let ctx: AudioContext | null = null;
let out: GainNode | null = null;
const clips = new Map<string, AudioBuffer>();

// ---------- the browser's own voices, as a fallback ----------

let chosen: SpeechSynthesisVoice | null = null;

// natural-sounding women's voices first (Edge's neural voices, Apple's premium voices, Google's)
const PREFERRED = [
  /microsoft (neerja|aria|jenny|sonia|libby|emma|ava|michelle|natasha|clara|maisie).*natural/i,
  /(ava|zoe|allison|samantha|serena|karen|moira|tessa|fiona|kate|stephanie|isha|lekha|veena).*\((premium|enhanced)\)/i,
  /google uk english female/i,
  /google us english/i,
  /^(samantha|serena|karen|moira|tessa|fiona|kate|isha|veena|lekha|ava|zoe|allison|susan|victoria)\b/i,
  /female/i,
];
// voices that are men's, or novelty voices
const NEVER =
  /\b(rishi|daniel|alex|fred|tom|oliver|arthur|aaron|gordon|lee|reed|rocko|eddy|grandpa|grandma|ralph|albert|junior|male|david|mark|guy|ryan|george|prabhat|ravi|hemant|thomas|jacques|bad news|good news|bells|boing|bubbles|cellos|jester|organ|superstar|trinoids|whisper|wobble|zarvox|bahh)\b/i;

function pickVoice() {
  if (typeof speechSynthesis === "undefined") return null;
  const voices = speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith("en") && !NEVER.test(v.name));
  for (const re of PREFERRED) {
    const v = voices.find((x) => re.test(x.name));
    if (v) return v;
  }
  return null; // better silent lips than a stranger's voice
}

export function voiceAvailable() {
  return typeof window !== "undefined" && ("AudioContext" in window || "webkitAudioContext" in window || "speechSynthesis" in window);
}

/** Call from a click: unlocks audio, loads the greeting and the fallback voice list. */
export function unlockVoice() {
  if (typeof window === "undefined") return;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (AC && !ctx) {
    ctx = new AC();
    out = ctx.createGain();
    out.gain.value = 1;
    out.connect(ctx.destination);
  }
  if (ctx) {
    void ctx.resume();
    // a silent buffer inside the gesture unlocks Safari and iOS
    const src = ctx.createBufferSource();
    src.buffer = ctx.createBuffer(1, 1, 22050);
    src.connect(ctx.destination);
    src.start();
    for (const [text, url] of Object.entries(CLIPS)) {
      if (clips.has(text)) continue;
      void fetch(url)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
        .then((b) => ctx!.decodeAudioData(b))
        .then((buf) => clips.set(text, buf))
        .catch(() => {});
    }
  }
  if ("speechSynthesis" in window) {
    chosen = pickVoice();
    speechSynthesis.onvoiceschanged = () => {
      chosen = pickVoice();
    };
    const u = new SpeechSynthesisUtterance(" ");
    u.volume = 0;
    speechSynthesis.speak(u);
  }
}

/** True when the server should speak her replies: sound on and audio unlocked. */
export function wantsServerVoice() {
  return !!ctx && useSalon.getState().voice;
}

// ---------- one queue for everything she says ----------

let queue = Promise.resolve();
let generation = 0;
const sources = new Set<AudioBufferSourceNode>();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function enqueue(run: (alive: () => boolean) => Promise<void>) {
  const gen = generation;
  const alive = () => gen === generation;
  queue = queue.then(() => (alive() ? run(alive) : undefined)).catch(() => {});
}

function endSpeech(id: number) {
  if (useSalon.getState().speech?.id === id) useSalon.getState().setSpeech(null);
}

/** Lips only, paced by the timeline (sound off, or no voice at all). */
async function mouthOnly(text: string, alive: () => boolean) {
  const tl = visemeTimeline(text, 1);
  const id = Math.random();
  useSalon.getState().setSpeech({ id, text, startedAt: performance.now(), timeline: tl, shift: 0 });
  await sleep(tl.duration * 1000 + 120);
  if (alive()) endSpeech(id);
}

/** The browser's own speech synthesis. */
function synth(text: string) {
  return new Promise<void>((resolve) => {
    const s = useSalon.getState();
    const tl = visemeTimeline(text, 1);
    const id = Math.random();
    let started = false;
    const begin = () => {
      if (started) return;
      started = true;
      s.setSpeech({ id, text, startedAt: performance.now(), timeline: tl, shift: 0 });
    };
    const end = () => {
      endSpeech(id);
      resolve();
    };
    const u = new SpeechSynthesisUtterance(text);
    u.voice = chosen;
    u.rate = 0.98;
    u.pitch = 1.04;
    u.onstart = begin;
    // keep the mouth on the word actually being spoken
    u.onboundary = (e) => {
      const sp = useSalon.getState().speech;
      if (!sp || sp.id !== id || e.name !== "word") return;
      const wi = text.slice(0, e.charIndex).split(/\s+/).filter(Boolean).length;
      const planned = tl.wordStarts[wi];
      if (planned === undefined) return;
      useSalon.getState().setSpeech({ ...sp, shift: (performance.now() - sp.startedAt) / 1000 - planned });
    };
    u.onend = end;
    u.onerror = end;
    speechSynthesis.speak(u);
    // some browsers never fire onstart for the first utterance
    setTimeout(begin, 600);
  });
}

// ---------- audio clips and streams ----------

const HOP = 480; // loudness window: 20 ms at 24 kHz

/** Audio for one thing she says, filling in as it streams from the server. */
class Clip {
  chunks: AudioBuffer[] = [];
  samples = 0;
  done = false;
  ok = true;
  env: number[] = [];
  peak = 0.04;
  private carry = new Float32Array(0);
  private waiters: (() => void)[] = [];
  constructor(
    readonly text: string,
    readonly rate: number,
  ) {}

  pushPcm(pcm: Float32Array) {
    if (!ctx || !pcm.length) return;
    const buf = ctx.createBuffer(1, pcm.length, this.rate);
    buf.copyToChannel(pcm as Float32Array<ArrayBuffer>, 0);
    this.chunks.push(buf);
    this.samples += pcm.length;
    // loudness per 20 ms, for the mouth
    const all = new Float32Array(this.carry.length + pcm.length);
    all.set(this.carry);
    all.set(pcm, this.carry.length);
    let i = 0;
    for (; i + HOP <= all.length; i += HOP) {
      let e = 0;
      for (let k = i; k < i + HOP; k++) e += all[k] * all[k];
      const rms = Math.sqrt(e / HOP);
      this.env.push(rms);
      this.peak = Math.max(this.peak * 0.999, rms);
    }
    this.carry = all.slice(i);
    this.notify();
  }

  pushBase64(b64: string) {
    const bin = atob(b64);
    const n = bin.length >> 1;
    const pcm = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const v = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8);
      pcm[i] = (v >= 0x8000 ? v - 0x10000 : v) / 32768;
    }
    this.pushPcm(pcm);
  }

  finish(ok: boolean) {
    this.done = true;
    this.ok = ok;
    this.notify();
  }

  wait() {
    return new Promise<void>((r) => this.waiters.push(r));
  }

  private notify() {
    const w = this.waiters;
    this.waiters = [];
    w.forEach((f) => f());
  }
}

async function play(clip: Clip, alive: () => boolean, fallback?: () => string | undefined) {
  if (!ctx || !out) return;
  // a little audio in hand before starting, so a slow chunk never leaves a gap
  while (!clip.done && clip.samples < clip.rate * 0.35) await clip.wait();
  if (!alive()) return;
  if (!clip.samples) {
    const text = fallback?.();
    if (text) await (chosen ? synth(text) : mouthOnly(text, alive));
    return;
  }
  const c = ctx;
  let t0 = c.currentTime + 0.06;
  let at = t0;
  let next = 0;
  const tl = visemeTimeline(clip.text, 1);
  const id = Math.random();
  const schedule = () => {
    for (; next < clip.chunks.length; next++) {
      if (at < c.currentTime + 0.01) {
        // the stream fell behind: shift what is left rather than clip it
        const late = c.currentTime + 0.03 - at;
        at += late;
        t0 += late;
      }
      const src = c.createBufferSource();
      src.buffer = clip.chunks[next];
      src.connect(out!);
      src.start(at);
      src.onended = () => sources.delete(src);
      sources.add(src);
      at += clip.chunks[next].duration;
    }
  };
  schedule();
  const played = () => Math.max(0, c.currentTime - t0);
  useSalon.getState().setSpeech({
    id,
    text: clip.text,
    startedAt: performance.now() + (t0 - c.currentTime) * 1000,
    timeline: tl,
    shift: 0,
    // the timeline stretched over the audio's real length (its estimate until the stream ends)
    progress: () => {
      const total = clip.done ? clip.samples / clip.rate : Math.max(clip.samples / clip.rate, tl.duration);
      return (played() / Math.max(total, 0.1)) * tl.duration;
    },
    level: () => {
      const v = clip.env[Math.floor((played() * clip.rate) / HOP)] ?? 0;
      return Math.min(1, v / (clip.peak * 0.55));
    },
  });
  while (alive()) {
    if (!clip.done) {
      await Promise.race([clip.wait(), sleep(250)]);
      schedule();
      continue;
    }
    schedule();
    const left = at - c.currentTime;
    if (left <= 0.02) break;
    await sleep(Math.min(left * 1000, 250));
  }
  endSpeech(id);
  await sleep(140); // a breath between sentences
}

/** Say `text`: the recorded clip when there is one, else the fallback voice (or lips only). */
export function say(text: string) {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return;
  enqueue(async (alive) => {
    const s = useSalon.getState();
    if (!s.voice) return mouthOnly(clean, alive);
    const rec = clips.get(clean);
    if (rec && ctx) {
      const clip = new Clip(clean, rec.sampleRate);
      clip.pushPcm(rec.getChannelData(0));
      clip.finish(true);
      return play(clip, alive);
    }
    if (chosen && "speechSynthesis" in window) return synth(clean);
    return mouthOnly(clean, alive);
  });
}

/** Her reply as the server speaks it: segments of PCM arriving in the concierge stream. */
export function serverVoice(rate: number) {
  const clips = new Map<number, Clip>();
  const fallbacks = new Map<number, string>();
  return {
    start(seg: number, text: string) {
      const clip = new Clip(text, rate);
      clips.set(seg, clip);
      enqueue((alive) => play(clip, alive, () => fallbacks.get(seg)));
    },
    chunk(seg: number, data: string) {
      clips.get(seg)?.pushBase64(data);
    },
    end(seg: number, ok: boolean, fallback?: string) {
      if (fallback) fallbacks.set(seg, fallback);
      clips.get(seg)?.finish(ok);
    },
    /** text the server could not voice: the browser says it */
    fallback(text: string) {
      enqueue((alive) => (chosen ? synth(text) : mouthOnly(text, alive)));
    },
  };
}

export function hush() {
  generation++;
  queue = Promise.resolve();
  for (const s of sources) {
    try {
      s.stop();
    } catch {}
  }
  sources.clear();
  if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
  useSalon.getState().setSpeech(null);
}
