"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { GREETING, SUGGESTIONS, type ConciergeEvent, type ConciergeRequest } from "@/lib/concierge-protocol";
import { cn } from "@/lib/format";
import { useSalon } from "@/store/salon";
import { useShowroom, type ChatEntry } from "@/store/showroom";

import { say, serverVoice, wantsServerVoice } from "../salon/voice";

import { actionLabel } from "./labels";
import { useActionRunner } from "./useActionRunner";

/** Lets any part of the page hand the concierge a question ("Ask about this piece"). */
export const conciergeBus: { ask: (text: string) => void; focus: () => void } = { ask: () => {}, focus: () => {} };

const uid = () => Math.random().toString(36).slice(2, 10);

type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

export function Concierge() {
  const chat = useShowroom((s) => s.chat);
  const setChat = useShowroom((s) => s.setChat);
  const busy = useShowroom((s) => s.busy);
  const setBusy = useShowroom((s) => s.setBusy);
  const quiet = useShowroom((s) => s.quiet);
  const setQuiet = useShowroom((s) => s.setQuiet);
  const catalogue = useShowroom((s) => s.catalogue);
  const run = useActionRunner();
  const [input, setInput] = useState("");
  const [history, setHistory] = useState(false);
  const [hover, setHover] = useState(false);
  const [focused, setFocused] = useState(false);
  const [listening, setListening] = useState(false);
  const [speech, setSpeech] = useState<SpeechRecognitionLike | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // the greeting, once per visit
  useEffect(() => {
    if (useShowroom.getState().chat.length || useShowroom.getState().world === "salon") return;
    const id = setTimeout(() => setChat((c) => (c.length ? c : [{ id: "greeting", role: "assistant", text: GREETING, actions: [] }])), 900);
    return () => clearTimeout(id);
  }, [setChat]);

  // voice input where the browser offers it
  useEffect(() => {
    const W = window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike; webkitSpeechRecognition?: new () => SpeechRecognitionLike };
    const Ctor = W.SpeechRecognition ?? W.webkitSpeechRecognition;
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = "en-IN";
    rec.interimResults = true;
    // feature detection has to wait for the browser; the server renders without a mic
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSpeech(rec);
  }, []);

  const send = useCallback(
    async (raw: string) => {
      const text = raw.trim();
      if (!text || useShowroom.getState().busy) return;
      setInput("");
      setQuiet(false);
      useSalon.getState().setListening(false);
      const userEntry: ChatEntry = { id: uid(), role: "user", text, actions: [] };
      const reply: ChatEntry = { id: uid(), role: "assistant", text: "", actions: [], pending: true };
      const before = useShowroom.getState().chat;
      setChat((c) => [...c, userEntry, reply]);
      setBusy(true);
      const st = useShowroom.getState();
      const body: ConciergeRequest = {
        messages: [...before, userEntry].filter((m) => m.text).map((m) => ({ role: m.role, content: m.text })).slice(-16),
        context: {
          stage: {
            mode: st.stage.mode,
            slug: st.stage.slug,
            metal: st.stage.metal,
            compare: st.stage.compare,
            category: st.stage.category,
            focus: st.focus ?? undefined,
          },
          shown: st.shown,
        },
        // in the salon with sound on, the server speaks her reply as it writes it
        voice: st.world === "salon" && wantsServerVoice(),
      };
      const patch = (fn: (e: ChatEntry) => ChatEntry) => setChat((c) => c.map((e) => (e.id === reply.id ? fn(e) : e)));
      // in the salon she says it aloud, a sentence at a time as the words arrive
      const inSalon = useShowroom.getState().world === "salon";
      let heard = "";
      let spoken = 0;
      let voiced: ReturnType<typeof serverVoice> | null = null;
      const speak = (final: boolean) => {
        if (!inSalon || voiced) return;
        const rest = heard.slice(spoken);
        const m = final ? rest.length : (() => {
          const re = /[.!?](\s|$)/g;
          let last = -1;
          let mm: RegExpExecArray | null;
          while ((mm = re.exec(rest))) last = mm.index + 1;
          return last;
        })();
        if (m > 0) {
          say(rest.slice(0, m));
          spoken += m;
        }
      };
      if (inSalon) {
        useSalon.getState().setThinking(true);
        useSalon.getState().gestureNow("nod");
      }
      try {
        const res = await fetch("/api/concierge", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
        if (!res.ok || !res.body) {
          const msg = (await res.json().catch(() => null))?.error ?? "I'm sorry, I couldn't hear that. Could you say it again?";
          patch((e) => ({ ...e, text: msg, pending: false }));
          return;
        }
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        let buf = "";
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let nl: number;
          while ((nl = buf.indexOf("\n")) >= 0) {
            const line = buf.slice(0, nl).trim();
            buf = buf.slice(nl + 1);
            if (!line) continue;
            const ev = JSON.parse(line) as ConciergeEvent;
            if (ev.type === "text") {
              patch((e) => ({ ...e, text: e.text + ev.delta }));
              heard += ev.delta;
              if (inSalon) useSalon.getState().setThinking(false);
              speak(false);
            }
            else if (ev.type === "replace") patch((e) => ({ ...e, text: ev.text }));
            else if (ev.type === "action") {
              patch((e) => ({ ...e, actions: [...e.actions, ev.action] }));
              run(ev.action);
            } else if (ev.type === "error") patch((e) => ({ ...e, text: e.text || ev.message }));
            else if (ev.type === "done") patch((e) => ({ ...e, provider: ev.provider }));
            else if (ev.type === "voice") voiced = serverVoice(ev.rate);
            else if (ev.type === "audio-start") voiced?.start(ev.seg, ev.text);
            else if (ev.type === "audio") voiced?.chunk(ev.seg, ev.data);
            else if (ev.type === "audio-end") voiced?.end(ev.seg, ev.ok, ev.fallback);
            else if (ev.type === "voice-fallback") voiced?.fallback(ev.text);
          }
        }
      } catch {
        patch((e) => ({ ...e, text: e.text || "I'm sorry, the line dropped for a moment. Could you ask again?" }));
      } finally {
        patch((e) => ({ ...e, pending: false, text: e.text.trim() }));
        speak(true);
        if (inSalon) useSalon.getState().setThinking(false);
        setBusy(false);
      }
    },
    [run, setBusy, setChat, setQuiet],
  );

  useEffect(() => {
    conciergeBus.ask = (t) => void send(t);
    conciergeBus.focus = () => inputRef.current?.focus();
  }, [send]);

  // reading the page: the concierge steps back until it is needed again
  useEffect(() => {
    let y = window.scrollY;
    const on = () => {
      if (Math.abs(window.scrollY - y) > 40) {
        y = window.scrollY;
        if (!useShowroom.getState().busy) setQuiet(true);
      }
    };
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, [setQuiet]);

  // "/" focuses the concierge from anywhere
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = document.activeElement;
      if (e.key === "/" && !(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  useEffect(() => {
    if (history) listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [chat, history]);

  const listen = () => {
    if (!speech) return;
    if (listening) {
      speech.stop();
      return;
    }
    let heard = "";
    speech.onresult = (e) => {
      heard = Array.from(e.results).map((r) => r[0].transcript).join(" ");
      setInput(heard);
    };
    speech.onend = () => {
      setListening(false);
      if (heard.trim()) void send(heard);
    };
    setListening(true);
    speech.start();
  };

  const world = useShowroom((s) => s.world);
  const salonPhase = useSalon((s) => s.phase);
  const last = [...chat].reverse().find((m) => m.role === "assistant");
  const lastUser = [...chat].reverse().find((m) => m.role === "user");
  const mode = useShowroom((s) => s.stage.mode);
  const showSuggestions = chat.length <= 1 && !busy && mode === "home";
  const atGate = world === "salon" && salonPhase !== "open";
  // on forms (checkout, an order) the concierge waits in the corner of the eye
  const formPage = mode === "checkout" || mode === "order";
  const receded = (quiet || formPage) && !hover && !focused && !history;
  const orbState = busy ? (last?.text ? "speaking" : "thinking") : listening ? "thinking" : "idle";

  return (
    <div
      className={cn(
        "pe-auto fixed bottom-3 left-1/2 z-50 w-[min(740px,calc(100vw-20px))] -translate-x-1/2 transition-[left,width,opacity,transform] duration-700 ease-[var(--ease-silk)] sm:bottom-6",
        atGate && "pointer-events-none translate-y-6 opacity-0",
        // beside a product, it sits under the stage rather than across the details
        mode === "product" && "lg:left-[calc((100vw-460px)/2)] lg:w-[min(680px,calc(100vw-520px))]",
        // on forms it waits in the corner, clear of the buttons
        formPage && receded && "sm:left-auto sm:right-6 sm:w-[280px] sm:translate-x-0",
      )}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      {/* the full conversation */}
      <div
        className={cn(
          "mb-3 origin-bottom overflow-hidden rounded-[22px] border border-white/60 bg-ivory/85 shadow-[0_30px_80px_-40px_rgba(40,26,12,0.5)] backdrop-blur-2xl transition-all duration-700 ease-[var(--ease-silk)]",
          history ? "max-h-[52vh] opacity-100" : "pointer-events-none max-h-0 opacity-0",
        )}
      >
        <div ref={listRef} className="no-scrollbar max-h-[52vh] space-y-5 overflow-y-auto px-6 py-6">
          {chat.map((m) => (
            <div key={m.id} className={m.role === "user" ? "text-right" : ""}>
              {m.role === "user" ? (
                <p className="inline-block rounded-2xl bg-sand/80 px-4 py-2 text-sm text-taupe">{m.text}</p>
              ) : (
                <div>
                  <p className="display text-[20px] italic leading-snug text-ink">{m.text || "…"}</p>
                  {m.actions.length > 0 && <Chips entry={m} catalogue={catalogue} />}
                  {m.provider && (
                    <p className="mt-1 text-[10px] uppercase tracking-[0.18em] text-stone/70">
                      {m.provider.startsWith("local") ? "offline concierge" : m.provider}
                    </p>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* the latest words, like a caption over the showroom */}
      {!history && last && (
        <div
          className={cn(
            "mb-3 px-2 text-center transition-all duration-700 ease-[var(--ease-silk)] sm:px-8",
            receded ? "pointer-events-none translate-y-2 opacity-0" : "opacity-100",
          )}
          aria-live="polite"
        >
          {lastUser && busy && <p className="eyebrow mb-2 truncate !normal-case !tracking-[0.06em] !text-[12px]">“{lastUser.text}”</p>}
          <div className="mx-auto inline-block max-w-[620px] rounded-[18px] bg-ivory/75 px-4 py-2.5 sm:rounded-[20px] sm:px-5 sm:py-3 shadow-[0_20px_50px_-35px_rgba(40,26,12,0.6)] backdrop-blur-xl">
            <p className="display text-[16.5px] italic leading-snug text-ink sm:text-[20px]">
              {last.text ? (
                last.text.split(/(\s+)/).map((w, i) => (
                  <span key={i} className="word-in">
                    {w}
                  </span>
                ))
              ) : (
                <span className="text-stone">…</span>
              )}
            </p>
            {last.actions.length > 0 && <Chips entry={last} catalogue={catalogue} center />}
          </div>
        </div>
      )}

      {showSuggestions && !receded && (
        <div className="no-scrollbar mb-3 flex gap-2 overflow-x-auto px-1 sm:flex-wrap sm:justify-center">
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              onClick={() => void send(s)}
              className="flex-none rounded-full border border-line bg-ivory/70 px-4 py-2 text-[12.5px] text-taupe backdrop-blur transition-colors hover:border-gold-soft hover:text-ink"
            >
              {s}
            </button>
          ))}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send(input);
        }}
        className={cn(
          "mx-auto flex items-center gap-3 rounded-full border border-white/70 bg-ivory/80 py-2 pl-2 pr-2 shadow-[0_24px_60px_-30px_rgba(40,26,12,0.55)] backdrop-blur-2xl transition-all duration-700 ease-[var(--ease-silk)]",
          receded ? "w-[260px] opacity-80" : "w-full",
        )}
      >
        <button type="button" onClick={() => setHistory((h) => !h)} className="orb" data-state={orbState} aria-label={history ? "Hide the conversation" : "Show the conversation"} />
        <input
          ref={inputRef}
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            useSalon.getState().setListening(e.target.value.length > 0);
          }}
          onFocus={() => {
            setFocused(true);
            setQuiet(false);
          }}
          onBlur={() => setFocused(false)}
          placeholder={listening ? "Listening…" : busy ? "Your consultant is replying…" : "Ask your consultant…"}
          className="min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-stone"
          aria-label="Message your jewellery consultant"
          maxLength={500}
        />
        {speech && !receded && (
          <button
            type="button"
            onClick={listen}
            className={cn("grid h-10 w-10 flex-none place-items-center rounded-full transition-colors", listening ? "bg-gold text-ivory" : "text-taupe hover:bg-sand")}
            aria-label={listening ? "Stop listening" : "Speak"}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
              <rect x="9" y="3" width="6" height="11" rx="3" />
              <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
            </svg>
          </button>
        )}
        <button
          type="submit"
          disabled={busy || !input.trim()}
          className="grid h-10 w-10 flex-none place-items-center rounded-full bg-ink text-ivory transition-opacity disabled:opacity-25"
          aria-label="Send"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
            <path d="M5 12h14M13 6l6 6-6 6" />
          </svg>
        </button>
      </form>
    </div>
  );
}

function Chips({ entry, catalogue, center = false }: { entry: ChatEntry; catalogue: Parameters<typeof actionLabel>[1]; center?: boolean }) {
  return (
    <div className={cn("mt-2 flex flex-wrap gap-1.5", center && "justify-center")}>
      {entry.actions.map((a, i) => (
        <span key={i} className="rounded-full border border-gold-soft/50 bg-gold-pale/50 px-2.5 py-0.5 text-[10.5px] tracking-wide text-gold">
          {actionLabel(a, catalogue)}
        </span>
      ))}
    </div>
  );
}
