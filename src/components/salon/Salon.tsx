"use client";

import { useProgress } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import { Bloom, EffectComposer } from "@react-three/postprocessing";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";

import { cn } from "@/lib/format";
import { useSalon } from "@/store/salon";
import { useShowroom } from "@/store/showroom";

import { duckAmbience, startAmbience, stopAmbience } from "./ambience";
import { SalonPanel } from "./SalonPanel";
import { SalonScene } from "./SalonScene";
import { hush, unlockVoice, voiceAvailable } from "./voice";

/** The entrance: the salon's glass doors, closed, the room glowing beyond them. */
function Gate() {
  const phase = useSalon((s) => s.phase);
  const { progress, active } = useProgress();
  const ready = !active && progress >= 100;
  const enter = () => {
    unlockVoice();
    startAmbience();
    useSalon.getState().setPhase("entering");
  };
  return (
    <div
      className={cn(
        "pe-auto fixed inset-0 z-[45] flex flex-col items-center justify-end pb-[14vh] text-center transition-opacity duration-[1.4s] ease-[var(--ease-silk)]",
        phase === "gate" ? "opacity-100" : "pointer-events-none opacity-0",
      )}
      style={{ background: "radial-gradient(80% 70% at 50% 45%, transparent 0%, rgba(14,10,8,0.25) 55%, rgba(14,10,8,0.82) 100%)" }}
    >
      <p className="eyebrow !text-[#d9c49c]" style={{ animation: "word-in 1.4s var(--ease-silk) 0.3s both" }}>
        Haute joaillerie · Kala Ghoda, Mumbai
      </p>
      <h1 className="display mt-4 text-[64px] tracking-[0.36em] text-[#fbf5ea] sm:text-[96px]" style={{ marginRight: "-0.36em", animation: "word-in 1.6s var(--ease-silk) 0.5s both" }}>
        AURELLE
      </h1>
      <p className="display mt-3 max-w-md px-6 text-[21px] italic text-[#e9dcc8]" style={{ animation: "word-in 1.6s var(--ease-silk) 0.8s both" }}>
        Your consultant is waiting inside.
      </p>
      <div className="mt-9 flex flex-col items-center gap-4 sm:flex-row" style={{ animation: "word-in 1.6s var(--ease-silk) 1.1s both" }}>
        <button onClick={enter} disabled={!ready} className="btn btn-gold relative !h-14 min-w-[230px] overflow-hidden !px-10 !text-[13px] disabled:!opacity-100" data-testid="enter-salon">
          {!ready && <span className="absolute inset-y-0 left-0 bg-white/20 transition-[width] duration-500" style={{ width: `${progress}%` }} />}
          <span className="relative">{ready ? "Enter the salon" : `Preparing the salon · ${Math.round(progress)}%`}</span>
        </button>
        <Link href="/collections" className="eyebrow link-underline !text-[#d9cfc2]">
          or browse the collection
        </Link>
      </div>
      <p className="mt-6 text-[11px] tracking-wide text-[#bfb2a2]">She will speak to you: turn your sound on.</p>
    </div>
  );
}

function VoiceToggle() {
  const voice = useSalon((s) => s.voice);
  const phase = useSalon((s) => s.phase);
  if (phase !== "open" || !voiceAvailable()) return null;
  return (
    <button
      onClick={() => {
        if (voice) {
          hush();
          stopAmbience();
        } else startAmbience();
        useSalon.getState().setVoice(!voice);
      }}
      className="pe-auto fixed left-4 top-[calc(var(--header-h)+12px)] z-40 flex items-center gap-2 rounded-full border border-white/40 bg-[#1b1714]/55 px-3.5 py-2 text-[11px] uppercase tracking-[0.2em] text-[#f3ece2] backdrop-blur sm:left-8"
      aria-pressed={voice}
    >
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
        <path d="M4 9v6h4l5 4V5L8 9H4Z" />
        {voice ? <path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11" /> : <path d="m17 9 4 6M21 9l-4 6" />}
      </svg>
      {voice ? "Sound on" : "Sound off"}
    </button>
  );
}

/** Drag anywhere to turn the piece she has lifted out. */
function useDragToTurn() {
  const last = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    const down = (e: PointerEvent) => {
      if (!useSalon.getState().presented || (e.target as HTMLElement).closest(".pe-auto:not(canvas)")) return;
      last.current = { x: e.clientX, y: e.clientY };
    };
    const move = (e: PointerEvent) => {
      if (!last.current) return;
      const d = useSalon.getState().drag;
      d.yaw += (e.clientX - last.current.x) * 0.008;
      d.pitch += (e.clientY - last.current.y) * 0.006;
      last.current = { x: e.clientX, y: e.clientY };
    };
    const up = () => (last.current = null);
    window.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      window.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, []);
}

/**
 * Render quality, adapted to the machine. The salon is bound by pixels, not geometry: on an
 * M1 at a Retina pixel ratio of 2 it drew 18-27 fps, at 1.25 with 2x MSAA 56-79 fps. It starts
 * there, steps down while frames run slow and up (to 1.5) while there is room to spare, and
 * never climbs back to a level that was already too slow, so it settles instead of see-sawing.
 * If a step down does not make frames faster, pixels were not the limit (a 30 fps energy
 * saver, a busy CPU): it steps back up and leaves quality alone.
 */
const LEVELS = [
  { dpr: 1, msaa: 0 },
  { dpr: 1, msaa: 2 },
  { dpr: 1.25, msaa: 2 },
  { dpr: 1.5, msaa: 2 },
];
const START = 2;

function Governor({ level, setLevel }: { level: number; setLevel: (l: number) => void }) {
  const phase = useSalon((s) => s.phase);
  const st = useRef({ t0: 0, frames: 0, slow: 0, fast: 0, skip: 2, peak: 0, ceiling: LEVELS.length - 1, before: 0, from: -1, frozen: false });
  // the entrance is the heaviest view: inside, the room gets a fresh chance
  useEffect(() => {
    if (phase !== "open") return;
    st.current.ceiling = LEVELS.length - 1;
    st.current.skip = 2;
    st.current.frozen = false;
    st.current.from = -1;
    if (level < START) setLevel(START);
    // only on arrival
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);
  useEffect(() => {
    st.current.skip = 1; // the frame after a change reallocates render targets
  }, [level]);
  useFrame(() => {
    const g = st.current;
    const now = performance.now();
    if (!g.t0) {
      g.t0 = now;
      return;
    }
    g.frames++;
    const span = now - g.t0;
    if (span < 1500) return;
    const fps = (g.frames * 1000) / span;
    g.frames = 0;
    g.t0 = now;
    if (g.frozen || document.hidden || (window as unknown as { __quality?: number }).__quality !== undefined) return;
    if (g.skip > 0) {
      g.skip--;
      return;
    }
    if (g.from >= 0) {
      // the first reading after a step down: did fewer pixels help?
      const helped = fps > g.before * 1.1;
      const from = g.from;
      g.from = -1;
      if (!helped) {
        g.frozen = true;
        setLevel(from);
        return;
      }
    }
    g.peak = Math.max(g.peak, fps);
    const hz = g.peak > 100 ? 120 : 60; // the display, judged by the fastest it has ever drawn
    if (fps < hz * 0.88) {
      g.fast = 0;
      if (++g.slow >= 2 && level > 0) {
        g.slow = 0;
        g.ceiling = level - 1;
        g.before = fps;
        g.from = level;
        setLevel(level - 1);
      }
    } else if (fps > hz * 0.97) {
      g.slow = 0;
      if (++g.fast >= 4 && level < g.ceiling) {
        g.fast = 0;
        setLevel(level + 1);
      }
    } else {
      g.slow = 0;
      g.fast = 0;
    }
  });
  return null;
}

type Pin = number | { dpr: number; msaa: number }; // window.__quality, for the probe and the film

function useQuality() {
  const pin = typeof window === "undefined" ? undefined : (window as unknown as { __quality?: Pin }).__quality;
  const [level, setLevel] = useState(() => (typeof pin === "number" ? pin : START));
  const cap = typeof window === "undefined" ? 2 : Math.max(1, window.devicePixelRatio || 1);
  // the film renders frame by frame, so it can afford a supersampled picture
  if (pin && typeof pin === "object") return { level, setLevel, dpr: pin.dpr, msaa: pin.msaa };
  const q = LEVELS[level];
  return { level, setLevel, dpr: Math.min(q.dpr, cap), msaa: q.msaa };
}

export function Salon() {
  useDragToTurn();
  const quality = useQuality();
  // the music steps back whenever she speaks
  useEffect(() => useSalon.subscribe((s, prev) => s.speech !== prev.speech && duckAmbience(!!s.speech)), []);
  useEffect(() => {
    const show = useShowroom.getState();
    show.setWorld("salon");
    show.setStage({ mode: "home" });
    return () => {
      useShowroom.getState().setWorld(null);
      hush();
      stopAmbience();
      const s = useSalon.getState();
      s.present(null);
      s.setHighlight([]);
    };
  }, []);
  return (
    <>
      <div className="fixed inset-0 z-0 bg-[#120d0a]">
        <Canvas
          shadows
          dpr={quality.dpr}
          camera={{ fov: 36, near: 0.03, far: 80, position: [0, 1.62, 8.2] }}
          gl={{ antialias: true, toneMapping: THREE.NeutralToneMapping, toneMappingExposure: 1.0, powerPreference: "high-performance" }}
          onCreated={(st) => {
            const w = window as unknown as { __aurelleStage: boolean; __r3f: unknown };
            w.__aurelleStage = true;
            w.__r3f = st;
          }}
        >
          <Governor level={quality.level} setLevel={quality.setLevel} />
          <SalonScene />
          <EffectComposer multisampling={quality.msaa}>
            <Bloom mipmapBlur intensity={0.55} luminanceThreshold={0.92} luminanceSmoothing={0.15} radius={0.6} />
          </EffectComposer>
        </Canvas>
      </div>
      <Gate />
      <VoiceToggle />
      <SalonPanel />
    </>
  );
}
