import "server-only";

import type { ConciergeEvent } from "@/lib/concierge-protocol";

/**
 * The consultant's voice: Gemini's speech models, streamed. The reply is spoken by the server
 * as the agent writes it, so the key never reaches the browser and there is no open
 * text-to-speech endpoint: only words the concierge actually said are ever voiced.
 *
 * Audio arrives as 16-bit mono PCM at 24 kHz.
 */

const BASE = "https://generativelanguage.googleapis.com/v1beta/models";
export const VOICE_RATE = 24000;

const MODELS = [process.env.TTS_MODEL, "gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts", "gemini-3.1-flash-tts-preview", "gemini-2.5-flash-preview-tts"].filter(
  (m, i, a): m is string => !!m && a.indexOf(m) === i,
);
const VOICE = process.env.TTS_VOICE || "Sulafat"; // Gemini's "warm" voice

// a model that answered 429 sits out for a minute (each has its own per-minute quota)
const restingUntil = new Map<string, number>();

export function voiceConfigured() {
  return !!process.env.GEMINI_API_KEY && process.env.TTS_PROVIDER !== "off";
}

/** Rupees the Indian way (₹1,25,000 is "1 lakh 25 thousand rupees"), carats, the house name. */
export function spoken(text: string) {
  const rupees = (n: number) => {
    const crore = Math.floor(n / 1e7);
    const lakh = Math.floor((n % 1e7) / 1e5);
    const rest = n % 1e5;
    const words = [crore && `${crore} crore`, lakh && `${lakh} lakh`, rest && (lakh || crore ? `${Math.floor(rest / 1000) ? `${Math.floor(rest / 1000)} thousand` : ""}${rest % 1000 ? ` ${rest % 1000}` : ""}`.trim() : rest.toLocaleString("en-US"))].filter(Boolean);
    return `${words.join(" ") || "0"} rupees`;
  };
  return text
    .replace(/(?:₹|\bRs\.?\s?|\bINR\s?)\s*(\d[\d,]*)/gi, (_, d: string) => rupees(Number(d.replace(/,/g, ""))))
    .replace(/\b(\d{1,2})\s?(?:k|kt|ct)\b/gi, "$1-carat")
    .replace(/\bAurelle\b/g, "Orelle")
    .replace(/\s+/g, " ")
    .trim();
}

// Only the line itself: given director's notes, these models sometimes read them aloud or
// weave their details into the speech. The voice (Sulafat) is warm without direction.
function prompt(text: string) {
  return spoken(text);
}

type Part = { inlineData?: { mimeType: string; data: string } };
type Chunk = { candidates?: { content?: { parts?: Part[] } }[]; error?: { code: number; message: string } };

/** Speak `text`, yielding PCM chunks as they arrive. Throws if every model is unavailable. */
export async function* speak(text: string, signal?: AbortSignal): AsyncGenerator<Buffer> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("no voice configured");
  const body = JSON.stringify({
    contents: [{ parts: [{ text: prompt(text) }] }],
    generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: VOICE } } } },
  });
  let lastError = "";
  for (const model of MODELS) {
    if ((restingUntil.get(model) ?? 0) > Date.now()) continue;
    const post = () =>
      fetch(`${BASE}/${model}:streamGenerateContent?alt=sse`, {
        method: "POST",
        headers: { "x-goog-api-key": key, "content-type": "application/json" },
        body,
        signal,
      }).catch((e: Error) => e);
    let res = await post();
    // a dropped connection is worth one more try before giving up on the voice
    if (res instanceof Error && !signal?.aborted) {
      await new Promise((r) => setTimeout(r, 400));
      res = await post();
    }
    if (res instanceof Error) {
      lastError = res.message;
      continue;
    }
    if (!res.ok || !res.body) {
      if (res.status === 429) restingUntil.set(model, Date.now() + 60_000);
      lastError = `${model} ${res.status}`;
      await res.body?.cancel();
      continue;
    }
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = "";
    let any = false;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true }).replace(/\r/g, "");
      let i: number;
      while ((i = buf.indexOf("\n\n")) >= 0) {
        const line = buf.slice(0, i).split("\n").find((l) => l.startsWith("data: "));
        buf = buf.slice(i + 2);
        if (!line) continue;
        const j = JSON.parse(line.slice(6)) as Chunk;
        if (j.error) throw new Error(`${model}: ${j.error.message}`);
        for (const p of j.candidates?.[0]?.content?.parts ?? []) {
          if (!p.inlineData?.data) continue;
          any = true;
          yield Buffer.from(p.inlineData.data, "base64");
        }
      }
    }
    if (any) return;
    lastError = `${model} returned no audio`;
  }
  throw new Error(`voice unavailable (${lastError})`);
}

/**
 * Turns a reply streaming in as text deltas into spoken segments. The first sentence is
 * voiced on its own so she starts speaking quickly; whatever arrives while it is being
 * generated is voiced together next, which keeps requests to two or three per reply.
 */
export function voicePipeline(send: (ev: VoiceEvent) => void, signal?: AbortSignal) {
  let text = "";
  let taken = 0;
  let ended = false;
  let failed = false;
  let seg = 0;
  let wake: (() => void) | null = null;
  const poke = () => {
    wake?.();
    wake = null;
  };

  const nextSegment = (): string | null => {
    const rest = text.slice(taken);
    if (ended) return rest.trim() ? rest : null;
    // up to the last sentence end so far
    const re = /[.!?…](["')\]]*)(\s|$)/g;
    let end = -1;
    let m: RegExpExecArray | null;
    while ((m = re.exec(rest))) end = m.index + 1 + m[1].length;
    return end > 0 && rest.slice(0, end).trim() ? rest.slice(0, end) : null;
  };

  const run = (async () => {
    for (;;) {
      let piece = nextSegment();
      while (piece === null && !ended) {
        await new Promise<void>((r) => (wake = r));
        piece = nextSegment();
      }
      if (piece === null) return;
      taken += piece.length;
      const say = piece.replace(/\s+/g, " ").trim();
      if (failed) {
        send({ type: "voice-fallback", text: say });
        continue;
      }
      const id = seg++;
      send({ type: "audio-start", seg: id, text: say });
      try {
        let any = false;
        for await (const pcm of speak(say, signal)) {
          any = true;
          send({ type: "audio", seg: id, data: pcm.toString("base64") });
        }
        send({ type: "audio-end", seg: id, ok: any });
      } catch (e) {
        console.warn("[voice]", (e as Error).message);
        failed = true;
        send({ type: "audio-end", seg: id, ok: false, fallback: say });
      }
    }
  })();

  return {
    push(delta: string) {
      text += delta;
      poke();
    },
    replace(full: string) {
      // the price guard rewrote the reply: voice only the corrected remainder
      if (full.startsWith(text.slice(0, taken))) text = full;
      poke();
    },
    end() {
      ended = true;
      poke();
      return run;
    },
  };
}

export type VoiceEvent = Extract<ConciergeEvent, { type: "voice" | "audio-start" | "audio" | "audio-end" | "voice-fallback" }>;
