"use client";

import { useSalon } from "@/store/salon";

import { visemeTimeline } from "./visemes";

/**
 * The consultant's voice: the browser's own speech synthesis (no key, no network), with the
 * mouth driven from the same text. Browsers only allow speech after a click, so the salon's
 * "Enter" button is what switches it on.
 */

let chosen: SpeechSynthesisVoice | null = null;

const PREFERRED = [/veena/i, /isha/i, /en-in/i, /serena/i, /kate/i, /martha/i, /samantha/i, /google uk english female/i, /female/i];

function pickVoice() {
  if (typeof speechSynthesis === "undefined") return null;
  const voices = speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith("en"));
  for (const re of PREFERRED) {
    const v = voices.find((x) => re.test(x.name) || re.test(x.lang));
    if (v) return v;
  }
  return voices[0] ?? null;
}

export function voiceAvailable() {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

/** Call from a click: unlocks audio and loads the voice list. */
export function unlockVoice() {
  if (!voiceAvailable()) return;
  chosen = pickVoice();
  speechSynthesis.onvoiceschanged = () => {
    chosen = pickVoice();
  };
  // a silent utterance inside the gesture unlocks speech on Safari and iOS
  const u = new SpeechSynthesisUtterance(" ");
  u.volume = 0;
  speechSynthesis.speak(u);
}

let queue = Promise.resolve();

/** Say `text` (or only mouth it when the voice is off). Sentences queue one after another. */
export function say(text: string) {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return;
  queue = queue.then(
    () =>
      new Promise<void>((resolve) => {
        const s = useSalon.getState();
        const rate = 0.98;
        const tl = visemeTimeline(clean, 1);
        const id = Math.random();
        const begin = () => s.setSpeech({ id, text: clean, startedAt: performance.now(), timeline: tl, shift: 0 });
        const end = () => {
          if (useSalon.getState().speech?.id === id) useSalon.getState().setSpeech(null);
          resolve();
        };
        if (!s.voice || !voiceAvailable()) {
          begin();
          setTimeout(end, tl.duration * 1000 + 120);
          return;
        }
        const u = new SpeechSynthesisUtterance(clean);
        if (chosen) u.voice = chosen;
        u.rate = rate;
        u.pitch = 1.04;
        u.onstart = begin;
        // keep the mouth on the word actually being spoken
        u.onboundary = (e) => {
          const sp = useSalon.getState().speech;
          if (!sp || sp.id !== id || e.name !== "word") return;
          const wi = clean.slice(0, e.charIndex).split(/\s+/).filter(Boolean).length;
          const planned = tl.wordStarts[wi];
          if (planned === undefined) return;
          const actual = (performance.now() - sp.startedAt) / 1000;
          useSalon.getState().setSpeech({ ...sp, shift: actual - planned });
        };
        u.onend = end;
        u.onerror = end;
        speechSynthesis.speak(u);
        // some browsers never fire onstart for the first utterance
        setTimeout(() => {
          if (!useSalon.getState().speech) begin();
        }, 600);
      }),
  );
}

export function hush() {
  if (voiceAvailable()) speechSynthesis.cancel();
  queue = Promise.resolve();
  useSalon.getState().setSpeech(null);
}
