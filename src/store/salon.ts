"use client";

import { create } from "zustand";

import type * as THREE from "three";

import type { Metal } from "@/data/catalogue";

import type { visemeTimeline } from "@/components/salon/visemes";

export type Gesture = "greet" | "present-left" | "present-right" | "present-front" | "nod" | "welcome";

export type Speech = {
  id: number;
  text: string;
  startedAt: number;
  timeline: ReturnType<typeof visemeTimeline>;
  shift: number;
  /** with real audio: where in the timeline the voice is now (seconds), and how loud (0–1) */
  progress?: () => number;
  level?: () => number;
};

type State = {
  /** gate: the closed doors; entering: the walk in; open: the salon is yours */
  phase: "gate" | "entering" | "open";
  voice: boolean;
  speech: Speech | null;
  gesture: { kind: Gesture; at: number } | null;
  thinking: boolean;
  /** the customer is typing: she gives them her attention */
  listening: boolean;
  /** the piece floating in front of the customer */
  presented: { slug: string; metal: Metal } | null;
  compare: [string, string] | null;
  /** vitrines lit for the current request */
  highlight: string[];
  /** the room as the jewellery sees it (a cube capture), once it exists */
  envMap: THREE.Texture | null;
  /** where the vitrines are, by slug (world space), for gestures and labels */
  vitrines: Record<string, { x: number; y: number; z: number }>;
  /** drag on the floating piece, consumed by it each frame (mutable on purpose: no re-renders) */
  drag: { yaw: number; pitch: number };
  setPhase: (p: State["phase"]) => void;
  setVoice: (v: boolean) => void;
  setSpeech: (s: Speech | null) => void;
  gestureNow: (g: Gesture) => void;
  setThinking: (b: boolean) => void;
  setListening: (b: boolean) => void;
  present: (p: State["presented"]) => void;
  setCompare: (c: State["compare"]) => void;
  setHighlight: (h: string[]) => void;
  setEnvMap: (t: THREE.Texture | null) => void;
  setVitrines: (v: State["vitrines"]) => void;
};

export const useSalon = create<State>((set) => ({
  phase: "gate",
  voice: true,
  speech: null,
  gesture: null,
  thinking: false,
  listening: false,
  presented: null,
  compare: null,
  highlight: [],
  envMap: null,
  vitrines: {},
  drag: { yaw: 0, pitch: 0 },
  setPhase: (phase) => set({ phase }),
  setVoice: (voice) => set({ voice }),
  setSpeech: (speech) => set({ speech }),
  gestureNow: (kind) => set({ gesture: { kind, at: performance.now() } }),
  setThinking: (thinking) => set({ thinking }),
  setListening: (listening) => set({ listening }),
  present: (presented) => set({ presented, compare: null }),
  setCompare: (compare) => set({ compare, presented: null }),
  setHighlight: (highlight) => set({ highlight }),
  setEnvMap: (envMap) => set({ envMap }),
  setVitrines: (vitrines) => set({ vitrines }),
}));
