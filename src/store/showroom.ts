"use client";

import { create } from "zustand";

import type { Category, Metal } from "@/data/catalogue";
import type { StageMode, UIAction, ViewOp } from "@/lib/concierge-protocol";
import type { CartView, ProductDTO } from "@/lib/types";

export type Stage = {
  mode: StageMode;
  slug?: string;
  metal?: Metal;
  compare?: [string, string];
  category?: Category;
};

export type ViewCommand = ViewOp & { id: number; slug: string };

export type ChatEntry = {
  id: string;
  role: "user" | "assistant";
  text: string;
  actions: UIAction[];
  pending?: boolean;
  provider?: string;
};

type State = {
  catalogue: ProductDTO[];
  stage: Stage;
  /** stage slots: DOM elements the 3D frames itself into */
  slots: Record<string, HTMLElement | null>;
  focus: string | null;
  views: ViewCommand[];
  spinning: boolean;
  shown: string[];
  bag: CartView;
  bagOpen: boolean;
  toast: string | null;
  chat: ChatEntry[];
  busy: boolean;
  quiet: boolean; // the concierge steps back while the customer handles the piece
  vitrine: string | null; // the piece turning in the entrance vitrine
  /** "salon" while the customer is inside the 3D boutique: actions play in the room, not across pages */
  world: "salon" | null;
  setCatalogue: (c: ProductDTO[]) => void;
  setStage: (s: Stage) => void;
  setMetal: (slug: string, metal: Metal) => void;
  setSlot: (name: string, el: HTMLElement | null) => void;
  view: (slug: string, op: ViewOp) => void;
  takeViews: (slug: string) => ViewCommand[];
  setFocus: (f: string | null) => void;
  setSpinning: (b: boolean) => void;
  markShown: (slug: string) => void;
  setBag: (b: CartView) => void;
  openBag: (b: boolean) => void;
  showToast: (t: string | null) => void;
  setChat: (fn: (c: ChatEntry[]) => ChatEntry[]) => void;
  setBusy: (b: boolean) => void;
  setQuiet: (b: boolean) => void;
  setVitrine: (slug: string | null) => void;
  setWorld: (w: "salon" | null) => void;
};

let viewId = 0;

export const useShowroom = create<State>((set, get) => ({
  catalogue: [],
  stage: { mode: "home" },
  slots: {},
  focus: null,
  views: [],
  spinning: false,
  shown: [],
  bag: { lines: [], count: 0, subtotal: 0 },
  bagOpen: false,
  toast: null,
  chat: [],
  busy: false,
  quiet: false,
  vitrine: null,
  world: null,
  setCatalogue: (catalogue) => set({ catalogue }),
  setStage: (stage) => {
    const prev = get().stage;
    const same = prev.mode === stage.mode && prev.slug === stage.slug && prev.compare?.join() === stage.compare?.join();
    set({ stage, ...(same ? {} : { focus: null, spinning: false }) });
    if (stage.slug) get().markShown(stage.slug);
    stage.compare?.forEach((s) => get().markShown(s));
  },
  setMetal: (slug, metal) => {
    const s = get().stage;
    if (s.slug === slug) set({ stage: { ...s, metal } });
  },
  setSlot: (name, el) => set((st) => ({ slots: { ...st.slots, [name]: el } })),
  view: (slug, op) => set((st) => ({ views: [...st.views, { ...op, slug, id: ++viewId }] })),
  takeViews: (slug) => {
    const mine = get().views.filter((v) => v.slug === slug);
    if (mine.length) set((st) => ({ views: st.views.filter((v) => v.slug !== slug) }));
    return mine;
  },
  setFocus: (focus) => set({ focus }),
  setSpinning: (spinning) => set({ spinning }),
  markShown: (slug) => set((st) => ({ shown: [...st.shown.filter((s) => s !== slug), slug].slice(-12) })),
  setBag: (bag) => set({ bag }),
  openBag: (bagOpen) => set({ bagOpen }),
  showToast: (toast) => set({ toast }),
  setChat: (fn) => set((st) => ({ chat: fn(st.chat) })),
  setBusy: (busy) => set({ busy }),
  setQuiet: (quiet) => set({ quiet }),
  setVitrine: (vitrine) => set({ vitrine }),
  setWorld: (world) => set({ world }),
}));

export const productBySlug = (slug?: string) => useShowroom.getState().catalogue.find((p) => p.slug === slug);
