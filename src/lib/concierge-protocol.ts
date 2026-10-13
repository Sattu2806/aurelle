/**
 * The contract between the concierge (server) and the showroom (browser).
 *
 * The model never touches the page. It calls tools; the server validates each call
 * against the catalogue and, if it is sound, streams a UIAction the browser executes.
 */

import type { Category, Metal } from "@/data/catalogue";

import type { CartView } from "./types";

export type StageMode = "home" | "collection" | "product" | "compare" | "cart" | "checkout" | "order" | "other";

export type StageContext = {
  mode: StageMode;
  slug?: string;
  metal?: Metal;
  compare?: string[];
  category?: Category;
  focus?: string;
};

export type ChatMessage = { role: "user" | "assistant"; content: string };

export type ConciergeRequest = {
  messages: ChatMessage[];
  context: { stage: StageContext; shown: string[] };
  voice?: boolean;
};

export type CollectionFilter = {
  category?: Category;
  metal?: Metal;
  gemstone?: "diamond" | "pearl" | "none";
  minPrice?: number;
  maxPrice?: number;
  occasion?: string;
};

export type ViewOp =
  | { op: "focus"; target: string }
  | { op: "rotate"; direction: "left" | "right" | "up" | "down"; degrees: number }
  | { op: "zoom"; direction: "in" | "out" }
  | { op: "reset" }
  | { op: "spin" }
  | { op: "stop" };

export type UIAction =
  | { type: "home" }
  | { type: "collection"; filter: CollectionFilter; slugs: string[] }
  | { type: "product"; slug: string; metal?: Metal }
  | { type: "metal"; slug: string; metal: Metal }
  | ({ type: "view"; slug: string } & ViewOp)
  | { type: "compare"; slugs: [string, string] }
  | { type: "bag"; cart: CartView; open: boolean }
  | { type: "checkout" };

export type ConciergeEvent =
  | { type: "text"; delta: string }
  | { type: "action"; action: UIAction }
  | { type: "replace"; text: string }
  | { type: "done"; provider: string; model?: string }
  | { type: "error"; message: string }
  // her voice, when the server speaks the reply: 16-bit mono PCM, base64, in segments
  | { type: "voice"; rate: number }
  | { type: "audio-start"; seg: number; text: string }
  | { type: "audio"; seg: number; data: string }
  | { type: "audio-end"; seg: number; ok: boolean; fallback?: string }
  | { type: "voice-fallback"; text: string };

export const GREETING =
  "Welcome to Aurelle. I'm your personal jewellery consultant. Are you looking for something special today?";

export const SUGGESTIONS = [
  "I'm looking for a gold necklace for my wife",
  "Something with diamonds under ₹1,00,000",
  "Show me your watches",
  "What would make a good anniversary gift?",
];
