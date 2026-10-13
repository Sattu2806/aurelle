import "server-only";

import { z } from "zod";

import { CATEGORIES, METAL_LABEL, METALS, type Metal } from "@/data/catalogue";
import type { CollectionFilter, StageContext, UIAction } from "@/lib/concierge-protocol";
import { formatINR } from "@/lib/format";
import { availability, type ProductDTO } from "@/lib/types";

import { addToCart, CartError, getCartView, removeFromCart } from "../cart";
import { searchProducts } from "../catalogue";

/**
 * The concierge's tools. Data tools answer from the database; UI tools are validated
 * here and turned into UIActions for the browser. Nothing the model writes reaches the
 * page without passing through one of these functions.
 */

export type TurnState = {
  sid: string;
  catalogue: ProductDTO[];
  stage: StageContext;
  shown: string[];
  actions: UIAction[];
};

type ToolResult = Record<string, unknown>;

const GEM = ["diamond", "pearl", "none"] as const;
const SORT = ["featured", "price_asc", "price_desc"] as const;
const VIEW_ACTIONS = ["focus", "rotate", "zoom_in", "zoom_out", "reset", "spin", "stop"] as const;
const DIRECTIONS = ["left", "right", "up", "down"] as const;

export function toolDefinitions(slugs: string[]) {
  const slug = { type: "string", enum: slugs, description: "A catalogue slug" };
  const metal = { type: "string", enum: [...METALS], description: "yellow, rose or white gold, or platinum" };
  const fn = (name: string, description: string, properties: Record<string, unknown> = {}, required: string[] = []) => ({
    type: "function" as const,
    function: { name, description, parameters: { type: "object", properties, required } },
  });
  return [
    fn(
      "search_catalogue",
      "Find pieces by category, metal, stone, budget or occasion. Returns real prices and availability. Use it before recommending.",
      {
        query: { type: "string", description: "Free words: recipient, occasion, style" },
        category: { type: "string", enum: [...CATEGORIES] },
        metal,
        gemstone: { type: "string", enum: [...GEM] },
        max_price: { type: "integer", description: "Budget ceiling in rupees" },
        min_price: { type: "integer", description: "Budget floor in rupees" },
        sort: { type: "string", enum: [...SORT] },
      },
    ),
    fn("get_product", "Full details of one piece: specs, every metal with its price, stock and lead time, the parts the viewer can focus on.", { slug }, ["slug"]),
    fn(
      "show_collection",
      "Show the customer a filtered collection grid on screen.",
      {
        category: { type: "string", enum: [...CATEGORIES] },
        metal,
        gemstone: { type: "string", enum: [...GEM] },
        max_price: { type: "integer" },
        min_price: { type: "integer" },
        occasion: { type: "string", description: "An occasion or recipient tag, e.g. anniversary, engagement, everyday, gift" },
      },
    ),
    fn("show_product", "Bring one piece onto the 3D stage in the centre of the screen.", { slug, metal }, ["slug"]),
    fn(
      "control_view",
      "Move the 3D camera around the piece on stage: focus on a named part, rotate, zoom, reset, or slowly spin.",
      {
        action: { type: "string", enum: [...VIEW_ACTIONS] },
        target: { type: "string", description: "For focus: one of the piece's focus ids" },
        direction: { type: "string", enum: [...DIRECTIONS] },
        degrees: { type: "number", description: "For rotate, default 90" },
      },
      ["action"],
    ),
    fn("compare_products", "Put two pieces side by side on stage and return both for you to compare.", {
      slugs: { type: "array", items: slug, minItems: 2, maxItems: 2 },
    }, ["slugs"]),
    fn("select_metal", "Switch the piece on stage (or the given piece) to another metal.", { metal, slug }, ["metal"]),
    fn("add_to_bag", "Add a piece to the shopping bag. Defaults to the piece and metal on stage.", {
      slug,
      metal,
      quantity: { type: "integer", minimum: 1, maximum: 3 },
    }),
    fn("remove_from_bag", "Remove a piece from the shopping bag.", { slug, metal }, ["slug"]),
    fn("show_bag", "Open the shopping bag and return what is in it."),
    fn(
      "go_to_checkout",
      "Take the customer to the checkout page to enter their details and pay. You cannot place the order or take payment: the customer does that.",
    ),
    fn("go_home", "Return to the showroom entrance."),
  ];
}

// ------------------------------------------------------------------ argument schemas

const Args = {
  search_catalogue: z.object({
    query: z.string().max(200).optional(),
    category: z.enum(CATEGORIES).optional(),
    metal: z.enum(METALS).optional(),
    gemstone: z.enum(GEM).optional(),
    max_price: z.number().int().positive().optional(),
    min_price: z.number().int().nonnegative().optional(),
    sort: z.enum(SORT).optional(),
  }),
  get_product: z.object({ slug: z.string() }),
  show_collection: z.object({
    category: z.enum(CATEGORIES).optional(),
    metal: z.enum(METALS).optional(),
    gemstone: z.enum(GEM).optional(),
    max_price: z.number().int().positive().optional(),
    min_price: z.number().int().nonnegative().optional(),
    occasion: z.string().max(40).optional(),
  }),
  show_product: z.object({ slug: z.string(), metal: z.enum(METALS).optional() }),
  control_view: z.object({
    action: z.enum(VIEW_ACTIONS),
    target: z.string().optional(),
    direction: z.enum(DIRECTIONS).optional(),
    degrees: z.number().min(5).max(360).optional(),
  }),
  compare_products: z.object({ slugs: z.array(z.string()).length(2) }),
  select_metal: z.object({ metal: z.enum(METALS), slug: z.string().optional() }),
  add_to_bag: z.object({ slug: z.string().optional(), metal: z.enum(METALS).optional(), quantity: z.number().int().min(1).max(3).optional() }),
  remove_from_bag: z.object({ slug: z.string(), metal: z.enum(METALS).optional() }),
  show_bag: z.object({}),
  go_to_checkout: z.object({}),
  go_home: z.object({}),
} as const;

export type ToolName = keyof typeof Args;

// ------------------------------------------------------------------ helpers

export function summary(p: ProductDTO) {
  return {
    slug: p.slug,
    name: p.name,
    category: p.category,
    tagline: p.tagline,
    stone: p.gemstone ? `${p.gemstone}${p.caratTotal ? `, ${p.caratTotal.toFixed(2)} ct total` : ""}` : "none (all gold)",
    metals: p.variants.map((v) => ({
      metal: METAL_LABEL[v.metal],
      id: v.metal,
      price: formatINR(v.price),
      availability: availability(v).label,
    })),
  };
}

function details(p: ProductDTO) {
  return {
    ...summary(p),
    description: p.description,
    specs: Object.fromEntries(p.specs.map((s) => [s.label, s.value])),
    focus_ids: p.focus.map((f) => f.id),
    pairs_with: p.pairsWith,
  };
}

const err = (message: string) => ({ error: message });

function find(state: TurnState, slug: string | undefined) {
  if (!slug) return null;
  return state.catalogue.find((p) => p.slug === slug) ?? null;
}

function unknownSlug(state: TurnState, slug: string) {
  return err(`No piece "${slug}". Valid slugs: ${state.catalogue.map((p) => p.slug).join(", ")}`);
}

function emit(state: TurnState, action: UIAction) {
  state.actions.push(action);
  // keep the turn's idea of the stage current, so "this" in a later call means the right piece
  if (action.type === "product") {
    state.stage = { mode: "product", slug: action.slug, metal: action.metal ?? state.catalogue.find((p) => p.slug === action.slug)?.defaultMetal };
    state.shown = [...state.shown.filter((s) => s !== action.slug), action.slug];
  } else if (action.type === "metal" && state.stage.slug === action.slug) {
    state.stage = { ...state.stage, metal: action.metal };
  } else if (action.type === "compare") {
    state.stage = { mode: "compare", compare: action.slugs };
    state.shown = [...state.shown.filter((s) => !action.slugs.includes(s)), ...action.slugs];
  } else if (action.type === "collection") {
    state.stage = { mode: "collection", category: action.filter.category };
  } else if (action.type === "view" && action.op === "focus") {
    state.stage = { ...state.stage, focus: action.target };
  } else if (action.type === "checkout") {
    state.stage = { mode: "checkout" };
  } else if (action.type === "home") {
    state.stage = { mode: "home" };
  }
}

/** The piece "this" refers to: on stage, else the last one shown. */
function current(state: TurnState) {
  return find(state, state.stage.slug) ?? find(state, state.shown[state.shown.length - 1]);
}

// ------------------------------------------------------------------ execution

export async function runTool(state: TurnState, name: string, raw: string): Promise<ToolResult> {
  if (!(name in Args)) return err(`Unknown tool ${name}`);
  let json: unknown;
  try {
    json = raw ? JSON.parse(raw) : {};
  } catch {
    return err("Arguments were not valid JSON");
  }
  const parsed = Args[name as ToolName].safeParse(json ?? {});
  if (!parsed.success) return err(`Invalid arguments: ${parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`);
  const a = parsed.data as Record<string, unknown>;

  switch (name as ToolName) {
    case "search_catalogue": {
      const results = searchProducts(state.catalogue, {
        query: a.query as string | undefined,
        category: a.category as CollectionFilter["category"],
        metal: a.metal as Metal | undefined,
        gemstone: a.gemstone as CollectionFilter["gemstone"],
        maxPrice: a.max_price as number | undefined,
        minPrice: a.min_price as number | undefined,
        sort: a.sort as "featured" | undefined,
      });
      return { count: results.length, results: results.map(summary) };
    }
    case "get_product": {
      const p = find(state, a.slug as string);
      return p ? details(p) : unknownSlug(state, a.slug as string);
    }
    case "show_collection": {
      const filter: CollectionFilter = {
        category: a.category as CollectionFilter["category"],
        metal: a.metal as Metal | undefined,
        gemstone: a.gemstone as CollectionFilter["gemstone"],
        maxPrice: a.max_price as number | undefined,
        minPrice: a.min_price as number | undefined,
        occasion: (a.occasion as string | undefined)?.toLowerCase(),
      };
      let results = searchProducts(state.catalogue, { ...filter, tag: filter.occasion });
      if (!results.length && filter.occasion) {
        // an occasion nobody tagged: fall back to the other filters rather than an empty grid
        delete filter.occasion;
        results = searchProducts(state.catalogue, filter);
      }
      emit(state, { type: "collection", filter, slugs: results.map((p) => p.slug) });
      return { shown: results.length, pieces: results.map(summary) };
    }
    case "show_product": {
      const p = find(state, a.slug as string);
      if (!p) return unknownSlug(state, a.slug as string);
      const metal = a.metal as Metal | undefined;
      if (metal && !p.variants.some((v) => v.metal === metal)) {
        return err(`${p.name} is made in ${p.variants.map((v) => v.metal).join(", ")}, not ${metal}`);
      }
      emit(state, { type: "product", slug: p.slug, metal: metal ?? p.defaultMetal });
      return { on_stage: summary(p), focus_ids: p.focus.map((f) => f.id), metal: metal ?? p.defaultMetal };
    }
    case "control_view": {
      const p = state.stage.mode === "product" ? find(state, state.stage.slug) : null;
      if (!p) return err("No single piece is on the stage. Call show_product first.");
      const action = a.action as (typeof VIEW_ACTIONS)[number];
      if (action === "focus") {
        const target = (a.target as string | undefined)?.toLowerCase();
        const f = p.focus.find((x) => x.id === target);
        if (!f) return err(`${p.name} has no "${a.target}". Focus ids: ${p.focus.map((x) => x.id).join(", ")}`);
        emit(state, { type: "view", slug: p.slug, op: "focus", target: f.id });
        return { ok: true, now_showing: f.label };
      }
      if (action === "rotate") {
        emit(state, { type: "view", slug: p.slug, op: "rotate", direction: (a.direction as "left") ?? "right", degrees: (a.degrees as number) ?? 90 });
        return { ok: true };
      }
      if (action === "zoom_in" || action === "zoom_out") {
        emit(state, { type: "view", slug: p.slug, op: "zoom", direction: action === "zoom_in" ? "in" : "out" });
        return { ok: true };
      }
      emit(state, { type: "view", slug: p.slug, op: action });
      return { ok: true };
    }
    case "compare_products": {
      const slugs = a.slugs as string[];
      if (slugs[0] === slugs[1]) return err("Choose two different pieces");
      const ps = slugs.map((s) => find(state, s));
      const missing = slugs.find((s, i) => !ps[i]);
      if (missing) return unknownSlug(state, missing);
      emit(state, { type: "compare", slugs: [slugs[0], slugs[1]] });
      return { side_by_side: ps.map((p) => details(p!)) };
    }
    case "select_metal": {
      const p = a.slug ? find(state, a.slug as string) : current(state);
      if (!p) return a.slug ? unknownSlug(state, a.slug as string) : err("No piece on stage to change");
      const v = p.variants.find((x) => x.metal === a.metal);
      if (!v) return err(`${p.name} is made in ${p.variants.map((x) => METAL_LABEL[x.metal]).join(", ")} only`);
      if (state.stage.mode !== "product" || state.stage.slug !== p.slug) emit(state, { type: "product", slug: p.slug, metal: v.metal });
      else emit(state, { type: "metal", slug: p.slug, metal: v.metal });
      return { piece: p.name, metal: METAL_LABEL[v.metal], price: formatINR(v.price), availability: availability(v).label };
    }
    case "add_to_bag": {
      const p = a.slug ? find(state, a.slug as string) : current(state);
      if (!p) return a.slug ? unknownSlug(state, a.slug as string) : err("Which piece? Nothing is on stage.");
      const metal = (a.metal as Metal | undefined) ?? (state.stage.slug === p.slug ? state.stage.metal : undefined) ?? p.defaultMetal;
      try {
        const cart = await addToCart(state.sid, p.slug, metal, (a.quantity as number) ?? 1);
        emit(state, { type: "bag", cart, open: false });
        return { added: `${p.name}, ${METAL_LABEL[metal]}`, bag: bagSummary(cart) };
      } catch (e) {
        if (e instanceof CartError) return err(e.message);
        throw e;
      }
    }
    case "remove_from_bag": {
      try {
        const cart = await removeFromCart(state.sid, a.slug as string, a.metal as Metal | undefined);
        emit(state, { type: "bag", cart, open: false });
        return { removed: a.slug, bag: bagSummary(cart) };
      } catch (e) {
        if (e instanceof CartError) return err(e.message);
        throw e;
      }
    }
    case "show_bag": {
      const cart = await getCartView(state.sid);
      emit(state, { type: "bag", cart, open: true });
      return bagSummary(cart);
    }
    case "go_to_checkout": {
      const cart = await getCartView(state.sid);
      if (cart.count === 0) return err("The bag is empty, so there is nothing to check out yet.");
      emit(state, { type: "checkout" });
      return { ok: true, bag: bagSummary(cart), note: "The customer enters their details and pays on the checkout page." };
    }
    case "go_home": {
      emit(state, { type: "home" });
      return { ok: true };
    }
  }
}

export function bagSummary(cart: Awaited<ReturnType<typeof getCartView>>) {
  return {
    items: cart.lines.map((l) => ({ piece: l.name, metal: METAL_LABEL[l.metal], quantity: l.quantity, price: formatINR(l.price) })),
    count: cart.count,
    subtotal: formatINR(cart.subtotal),
  };
}
