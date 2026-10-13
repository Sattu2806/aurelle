import "server-only";

import { CATEGORY_LABEL, METAL_LABEL, type Category, type Metal } from "@/data/catalogue";
import type { ConciergeEvent } from "@/lib/concierge-protocol";
import { formatINR } from "@/lib/format";
import { availability, type ProductDTO } from "@/lib/types";

import { getCartView } from "../cart";
import { searchProducts } from "../catalogue";
import { runTool, type TurnState } from "./tools";

/**
 * The concierge without a language model: intent rules over the same validated tools.
 * It keeps the showroom fully usable offline, makes demos deterministic, and is what the
 * end-to-end tests drive. Replies are composed from catalogue data only.
 */

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[’']/g, "'");

const CATEGORY_WORDS: [RegExp, Category][] = [
  [/\b(necklace|necklaces|pendant|pendants|chain)\b/, "necklaces"],
  [/\b(ring|rings|solitaire|engagement|band|bands|eternity)\b/, "rings"],
  [/\b(earring|earrings|studs?|drops?|ear)\b/, "earrings"],
  [/\b(bracelet|bracelets|bangle|bangles|tennis|cuff)\b/, "bracelets"],
  [/\b(watch|watches|timepiece)\b/, "watches"],
];

const METAL_WORDS: [RegExp, Metal][] = [
  [/\brose(\s*gold)?\b/, "rose"],
  [/\bwhite(\s*gold)?\b|\bsilver\b/, "white"],
  [/\bplatinum\b/, "platinum"],
  [/\byellow(\s*gold)?\b/, "yellow"],
];

const FOCUS_SYNONYMS: Record<string, string[]> = {
  pendant: ["pendant", "disc", "charm", "medallion"],
  rays: ["rays", "ray", "sunburst", "pattern", "engraving"],
  bail: ["bail", "loop", "hook"],
  chain: ["chain", "links"],
  clasp: ["clasp", "lock", "fastening", "closure"],
  diamond: ["diamond", "stone", "gem", "centre", "center", "pear", "rock"],
  stone: ["stone", "diamond", "gem", "centre", "center", "rock"],
  stones: ["stones", "diamonds", "gems"],
  halo: ["halo", "pave", "small diamonds", "surround"],
  claws: ["claws", "claw", "prongs", "prong", "setting"],
  profile: ["profile", "side", "gallery", "height"],
  band: ["band", "shank", "underneath", "bottom"],
  pearl: ["pearl", "pearls"],
  pair: ["pair", "both earrings", "together"],
  post: ["post", "back", "butterfly"],
  basket: ["basket", "back", "underneath"],
  links: ["links", "link", "hinge"],
  gadroons: ["gadroons", "flutes", "ridges", "pattern", "texture"],
  inside: ["inside", "interior", "inner"],
  dial: ["dial", "face", "mother of pearl"],
  markers: ["markers", "indices", "diamond markers", "hour markers"],
  hands: ["hands", "hand"],
  crown: ["crown", "winder"],
  lugs: ["lugs", "lug"],
  strap: ["strap", "leather", "band", "buckle"],
  caseback: ["caseback", "case back", "back of the watch"],
  home: ["whole", "full view", "entire"],
};

const has = (t: string, re: RegExp) => re.test(t);

function words(text: string) {
  return text.split(/\s+/);
}

async function* say(text: string): AsyncGenerator<ConciergeEvent> {
  for (const w of words(text)) {
    yield { type: "text", delta: `${w} ` };
    await new Promise((r) => setTimeout(r, 14));
  }
}

function budget(t: string): { max?: number; min?: number } {
  const amount = (num: string, unit?: string) => {
    const n = Number(num.replace(/,/g, ""));
    if (!unit) return n;
    if (unit === "k") return n * 1000;
    return n * 100000;
  };
  const m = t.match(/(under|below|less than|within|up to|upto|max(?:imum)?|budget(?: of| is)?|around|about)\s*(?:₹|rs\.?|inr)?\s*([\d,.]+)\s*(k|lakh|lakhs|lac|l)?\b/);
  if (m) {
    const n = amount(m[2], m[3] && m[3].startsWith("l") ? "l" : m[3]);
    if (/around|about/.test(m[1])) return { max: Math.round(n * 1.15), min: Math.round(n * 0.7) };
    return { max: n };
  }
  const o = t.match(/(over|above|more than|at least)\s*(?:₹|rs\.?|inr)?\s*([\d,.]+)\s*(k|lakh|lakhs|lac|l)?\b/);
  if (o) return { min: amount(o[2], o[3] && o[3].startsWith("l") ? "l" : o[3]) };
  return {};
}

/** availability, said aloud */
const spoken = (label: string) => label.replace(/ · /g, ", ").toLowerCase();
/** "the Mira Pearl Drop Earrings are", "the Aurora Pendant Necklace is" */
const isAre = (p: ProductDTO) => (/s$/.test(p.name) ? "are" : "is");

function priceOf(p: ProductDTO, metal?: Metal) {
  const v = p.variants.find((x) => x.metal === metal) ?? p.variants[0];
  return { v, text: `${formatINR(v.price)} in ${METAL_LABEL[v.metal].toLowerCase()}` };
}

function named(t: string, catalogue: ProductDTO[]) {
  return catalogue.filter((p) => {
    const first = norm(p.name).split(" ")[0];
    return new RegExp(`\\b${first}\\b`).test(t);
  });
}

function recipient(t: string) {
  const m = t.match(/\bfor (my |our )?(wife|husband|girlfriend|boyfriend|fiancee|fiance|mother|mum|mom|sister|daughter|partner|her|him|myself|friend)\b/);
  if (!m) return "";
  const who = m[2];
  if (who === "her" || who === "him") return " for her";
  if (who === "myself") return " for you";
  return ` for your ${who === "mum" || who === "mom" ? "mother" : who}`;
}

export async function* localConcierge(state: TurnState, message: string): AsyncGenerator<ConciergeEvent> {
  const t = norm(message);
  const cat = state.catalogue;
  const before = state.actions.length;
  const onStage = () => (state.stage.mode === "product" ? cat.find((p) => p.slug === state.stage.slug) ?? null : null);
  const last = () => cat.find((p) => p.slug === state.shown[state.shown.length - 1]) ?? null;
  const call = (name: string, args: Record<string, unknown> = {}) => runTool(state, name, JSON.stringify(args));
  const flush = function* () {
    for (const a of state.actions.slice(before)) yield { type: "action" as const, action: a };
  };

  const mentionedCategory = CATEGORY_WORDS.find(([re]) => has(t, re))?.[1];
  const mentionedMetal = METAL_WORDS.find(([re]) => has(t, re))?.[1];
  const names = named(t, cat);
  const piece = onStage() ?? last();

  // ------------------------------------------------ checkout
  if (has(t, /\b(ready to (buy|pay|order|check ?out)|check ?out|checkout|proceed to (pay|payment)|pay now|place (the|my|an) order|complete (the|my) (purchase|order))\b/)) {
    const res = await call("go_to_checkout");
    yield* flush();
    if ("error" in res) yield* say("Your bag is empty for now. Shall I add the piece you are looking at?");
    else {
      const cart = await getCartView(state.sid);
      yield* say(`Of course. Your bag comes to ${formatINR(cart.subtotal)}; I've opened the checkout, where you can add your details and confirm the payment yourself.`);
    }
    return;
  }

  // ------------------------------------------------ bag
  if (has(t, /\b(remove|take out|delete)\b/) && has(t, /\b(bag|cart|basket|it|this)\b/)) {
    const target = names[0] ?? piece;
    if (!target) return yield* say("Which piece would you like me to take out of the bag?");
    const res = await call("remove_from_bag", { slug: target.slug });
    yield* flush();
    return yield* say("error" in res ? `The ${target.name} isn't in your bag.` : `I've taken the ${target.name} out of your bag.`);
  }
  if (has(t, /\b(add|put)\b.*\b(bag|cart|basket)\b|\b(i'?ll take (it|this|that|them|one))\b|\bbuy (this|it|that)\b/)) {
    const target = names[0] ?? piece;
    if (!target) return yield* say("With pleasure. Which piece shall I add to your bag?");
    const metal = mentionedMetal && target.variants.some((v) => v.metal === mentionedMetal) ? mentionedMetal : undefined;
    const res = await call("add_to_bag", { slug: target.slug, ...(metal ? { metal } : {}) });
    yield* flush();
    if ("error" in res) return yield* say(`I couldn't add it: ${res.error}.`);
    const cart = await getCartView(state.sid);
    const line = cart.lines.find((l) => l.slug === target.slug);
    const av = line ? availability({ stock: line.stock, leadTimeDays: line.leadTimeDays }) : null;
    return yield* say(
      `The ${target.name} in ${METAL_LABEL[line?.metal ?? target.defaultMetal].toLowerCase()} ${isAre(target)} in your bag${av && !av.inStock ? `, ${spoken(av.label)}` : ""}. Your bag now comes to ${formatINR(cart.subtotal)}.`,
    );
  }
  if (has(t, /\b(show|open|view|see|what'?s in|check)\b.*\b(bag|cart|basket)\b/)) {
    await call("show_bag");
    yield* flush();
    const cart = await getCartView(state.sid);
    return yield* say(cart.count ? `You have ${cart.count} piece${cart.count > 1 ? "s" : ""} in your bag, ${formatINR(cart.subtotal)} in all.` : "Your bag is empty for now.");
  }

  // ------------------------------------------------ compare
  if (has(t, /\b(compare|side by side|both|together|difference|versus|vs)\b/) && !has(t, /\bpair\b/)) {
    const pair = names.slice(0, 2);
    if (pair.length < 2) {
      const recent = [...state.shown].reverse().map((s) => cat.find((p) => p.slug === s)!).filter(Boolean);
      for (const p of recent) if (pair.length < 2 && !pair.includes(p)) pair.push(p);
    }
    if (pair.length < 2) return yield* say("Which two pieces would you like to see side by side?");
    // oldest first: the piece shown earlier stands on the left
    pair.sort((a, b) => state.shown.indexOf(a.slug) - state.shown.indexOf(b.slug));
    await call("compare_products", { slugs: pair.map((p) => p.slug) });
    yield* flush();
    const [a, b] = pair;
    const quiet = (x: ProductDTO) => x.name.split(" ")[0];
    return yield* say(
      `Here they are side by side. The ${a.name} is ${a.highlight}, ${priceOf(a).text}; the ${b.name} is ${b.highlight}, ${priceOf(b).text}.${
        a.gemstone !== b.gemstone ? ` The ${quiet(b.gemstone ? b : a)} brings the sparkle; the ${quiet(b.gemstone ? a : b)} is quieter, for every day.` : ""
      }`,
    );
  }

  // ------------------------------------------------ the camera
  const stagePiece = onStage();
  if (stagePiece) {
    if (has(t, /\b(reset|original view|start over|full view|whole (piece|thing|necklace|ring|watch))\b/)) {
      await call("control_view", { action: "reset" });
      yield* flush();
      return yield* say(`Here is the whole ${stagePiece.name} again.`);
    }
    if (has(t, /\b(stop|hold still|pause)\b/)) {
      await call("control_view", { action: "stop" });
      yield* flush();
      return yield* say("Of course, I'll hold it still.");
    }
    if (has(t, /\b(spin|turntable|keep (turning|rotating)|go round|all around)\b/)) {
      await call("control_view", { action: "spin" });
      yield* flush();
      return yield* say("I'll turn it slowly for you, so you can see it from every side.");
    }
    if (has(t, /\b(rotate|turn|flip|other side|the back|behind|from above|from the top|from below)\b/)) {
      const direction = has(t, /\bleft\b/) ? "left" : has(t, /\b(above|top|up)\b/) ? "up" : has(t, /\b(below|under|down)\b/) ? "down" : "right";
      const degrees = has(t, /\b(around|other side|back|behind|flip|180)\b/) ? 180 : has(t, /\b45\b|slightly|a little|bit\b/) ? 45 : 90;
      await call("control_view", { action: "rotate", direction, degrees });
      yield* flush();
      return yield* say(degrees === 180 ? "Here is the other side." : "Turning it for you.");
    }
    const focus = stagePiece.focus.find((f) => {
      if (f.id === "home") return false;
      const syn = FOCUS_SYNONYMS[f.id] ?? [f.id];
      return syn.some((w) => new RegExp(`\\b${w}\\b`).test(t));
    });
    const wantsLook = has(t, /\b(zoom|closer|close up|close-up|focus|look at|see the|show (me )?the|detail|inspect|magnif)\b/);
    if (focus && (wantsLook || words(t).length <= 6)) {
      await call("control_view", { action: "focus", target: focus.id });
      yield* flush();
      const spec = stagePiece.specs.find((s) => norm(s.label).includes(focus.id.replace(/s$/, "")) || norm(s.value).includes(focus.id.replace(/s$/, "")));
      return yield* say(`${focus.label}${spec ? `: ${spec.value.charAt(0).toLowerCase()}${spec.value.slice(1)}` : ""}. Drag to turn it in the light.`);
    }
    if (has(t, /\b(zoom in|closer|bigger|enlarge)\b/)) {
      await call("control_view", { action: "zoom_in" });
      yield* flush();
      return yield* say("A little closer.");
    }
    if (has(t, /\b(zoom out|further|step back|smaller)\b/)) {
      await call("control_view", { action: "zoom_out" });
      yield* flush();
      return yield* say("Stepping back a little.");
    }
  }

  // ------------------------------------------------ metal on the piece in view
  if (piece && mentionedMetal && !mentionedCategory && names.length === 0 && has(t, /\b(change|switch|make|show|see|in|try|how about|what about|available|come)\b/)) {
    const res = await call("select_metal", { metal: mentionedMetal, slug: piece.slug });
    yield* flush();
    if ("error" in res) return yield* say(`The ${piece.name} is made in ${piece.variants.map((v) => METAL_LABEL[v.metal].toLowerCase()).join(", ")}.`);
    const { v } = priceOf(piece, mentionedMetal);
    const silver = has(t, /\bsilver\b/) ? "We don't work in silver, but white gold has the same cool light. " : "";
    return yield* say(`${silver}Here is the ${piece.name} in ${METAL_LABEL[mentionedMetal].toLowerCase()}: ${formatINR(v.price)}, ${availability(v).label.toLowerCase()}.`);
  }

  // ------------------------------------------------ questions about the piece in view
  if (piece && names.length === 0 && !mentionedCategory) {
    const metal = state.stage.slug === piece.slug ? state.stage.metal : undefined;
    if (has(t, /\b(how much|price|cost|expensive)\b/)) {
      const { v, text } = priceOf(piece, metal);
      const others = piece.variants.filter((x) => x.metal !== v.metal && x.price !== v.price);
      return yield* say(`The ${piece.name} ${isAre(piece)} ${text}${others.length ? `, and ${others.map((o) => `${formatINR(o.price)} in ${METAL_LABEL[o.metal].toLowerCase()}`).join(", ")}` : ""}.`);
    }
    if (has(t, /\b(stock|available|availability|deliver|delivery|ship|when can|how long|in time)\b/)) {
      const { v } = priceOf(piece, metal);
      const rest = piece.variants.filter((x) => x.metal !== v.metal).map((x) => `${METAL_LABEL[x.metal].toLowerCase()}, ${spoken(availability(x).label)}`);
      return yield* say(`In ${METAL_LABEL[v.metal].toLowerCase()}, the ${piece.name} ${isAre(piece)} ${spoken(availability(v).label)}.${rest.length ? ` In ${rest.join("; in ")}.` : ""}`);
    }
    if (has(t, /\b(tell me (more|about)|more about|details|specs|specification|made of|size|weight|carat|certificate|what is it|describe)\b/)) {
      return yield* say(`${piece.description} ${piece.specs.slice(0, 2).map((s) => `${s.label}: ${s.value}.`).join(" ")}`);
    }
  }

  // ------------------------------------------------ a piece by name
  if (names.length === 1 && !has(t, /\b(similar|like)\b/)) {
    const p = names[0];
    const metal = mentionedMetal && p.variants.some((v) => v.metal === mentionedMetal) ? mentionedMetal : undefined;
    await call("show_product", { slug: p.slug, ...(metal ? { metal } : {}) });
    yield* flush();
    return yield* say(`The ${p.name}: ${p.highlight}, ${priceOf(p, metal).text}, ${spoken(availability(priceOf(p, metal).v).label)}.`);
  }

  // ------------------------------------------------ something else
  if (has(t, /\b(something (else|different)|another|other (one|options|pieces)|alternatives?|anything else|show me more|not quite|don'?t like)\b/)) {
    const base = piece;
    const pool = cat.filter((p) => !state.shown.includes(p.slug));
    const sameCat = pool.filter((p) => !base || p.category === base.category);
    const next = (sameCat.length ? sameCat : pool)[0];
    if (!next) return yield* say("You've seen every piece in the salon now. Would you like to compare two of them side by side?");
    await call("show_product", { slug: next.slug });
    yield* flush();
    return yield* say(`Then perhaps the ${next.name}: ${next.highlight}, ${priceOf(next).text}.`);
  }

  // ------------------------------------------------ discovery
  const wantsDiamond = has(t, /\b(diamond|diamonds|sparkle|sparkly|brilliant)\b/);
  const wantsPearl = has(t, /\bpearls?\b/);
  const plainGold = has(t, /\bgold\b/) && !wantsDiamond && !wantsPearl;
  const { max, min } = budget(t);
  const occasion = (t.match(/\b(anniversary|engagement|proposal|birthday|wedding|gift|everyday|milestone|bridal)\b/) ?? [])[1];
  const discovery =
    mentionedCategory || wantsDiamond || wantsPearl || max || min || occasion || plainGold || mentionedMetal || has(t, /\b(looking for|show me|do you have|recommend|suggest|ideas?|browse)\b/);
  if (discovery) {
    // "something with diamonds" while looking at necklaces means diamond necklaces
    const category = mentionedCategory ?? (!max && !min && !occasion && piece && (wantsDiamond || wantsPearl) ? piece.category : undefined);
    const metal = mentionedMetal;
    const gemstone = wantsDiamond ? "diamond" : wantsPearl ? "pearl" : undefined;
    const tagged = occasion ? searchProducts(cat, { category, metal, gemstone, maxPrice: max, minPrice: min, tag: occasion }) : [];
    let found = tagged.length ? tagged : searchProducts(cat, { category, metal, gemstone, maxPrice: max, minPrice: min, query: t });
    if (plainGold && !gemstone) found = [...found].sort((a, b) => Number(a.gemstone !== null) - Number(b.gemstone !== null));
    if (!found.length) {
      const nearest = searchProducts(cat, { category, gemstone, sort: "price_asc" })[0];
      if (nearest) {
        await call("show_product", { slug: nearest.slug });
        yield* flush();
        return yield* say(`Nothing quite matches that, I'm afraid. The closest is the ${nearest.name}, ${priceOf(nearest).text}.`);
      }
      return yield* say("I'm afraid we don't have that in the salon. Could I show you our necklaces, rings, earrings, bracelets or the Heure watch instead?");
    }
    const unseen = found.filter((p) => !state.shown.includes(p.slug));
    const top = (unseen.length ? unseen : found)[0];
    // "something with diamonds" while looking at a piece is a follow-up: just bring the piece
    const showGrid = found.length > 1 && Boolean(mentionedCategory || max || min || occasion || !piece);
    if (showGrid) await call("show_collection", { category, metal, gemstone, max_price: max, min_price: min, occasion: tagged.length ? occasion : undefined });
    await call("show_product", { slug: top.slug, ...(metal && top.variants.some((v) => v.metal === metal) ? { metal } : {}) });
    yield* flush();
    const shownMetal = metal && top.variants.some((v) => v.metal === metal) ? metal : undefined;
    const who = recipient(t);
    const where = max ? ` under ${formatINR(max)}` : "";
    const what = category ? CATEGORY_LABEL[category].toLowerCase() : "pieces";
    const lead = showGrid
      ? `I have ${found.length === 2 ? "two" : "a few"} beautiful ${what}${where}${occasion && tagged.length ? ` for an ${occasion}`.replace(/ an ([^aeiou])/, " a $1") : ""}${who}. `
      : piece && (wantsDiamond || wantsPearl)
        ? "Indeed. "
        : "";
    const also = found.length > 1 ? found.find((p) => p.slug !== top.slug) : null;
    return yield* say(
      `${lead}Let me show you the ${top.name}: ${top.highlight}, ${priceOf(top, shownMetal).text}.${
        also ? (showGrid ? ` The ${also.name.split(" ")[0]} is beside it in the collection too.` : ` There is also the ${also.name}.`) : ""
      }`,
    );
  }

  // ------------------------------------------------ small talk
  if (has(t, /\b(thank|thanks|lovely|beautiful|perfect|gorgeous)\b/)) return yield* say("It's a pleasure. Is there anything else you would like to see?");
  if (has(t, /^(hi|hello|hey|good (morning|afternoon|evening)|namaste)\b/))
    return yield* say("Hello, and welcome. Are you looking for a gift, or something for yourself?");
  if (has(t, /\b(home|entrance|start|back to the (start|beginning))\b/)) {
    await call("go_home");
    yield* flush();
    return yield* say("Back at the entrance. Where shall we go next?");
  }
  yield* say("I can show you necklaces, rings, earrings, bracelets or our Heure watch, by budget, stone or occasion. What do you have in mind?");
}

/** One sentence about what the showroom is showing now, from the turn's last action. */
export function narrate(state: TurnState) {
  const last = state.actions[state.actions.length - 1];
  const piece = (slug?: string) => state.catalogue.find((p) => p.slug === slug);
  switch (last?.type) {
    case "product": {
      const p = piece(last.slug);
      return p ? `Here is the ${p.name}: ${p.highlight}, ${priceOf(p, last.metal).text}.` : "Here you are.";
    }
    case "compare":
      return `Here are the ${piece(last.slugs[0])?.name} and the ${piece(last.slugs[1])?.name}, side by side.`;
    case "collection":
      return `Here ${last.slugs.length === 1 ? "is the piece" : `are ${last.slugs.length} pieces`} that match.`;
    case "bag":
      return `Your bag now comes to ${formatINR(last.cart.subtotal)}.`;
    case "checkout":
      return "I've opened the checkout for you; you confirm the payment there yourself.";
    default:
      return "Here you are.";
  }
}
