import "server-only";

import { METAL_LABEL } from "@/data/catalogue";
import type { StageContext } from "@/lib/concierge-protocol";
import { formatINR } from "@/lib/format";
import { availability, type CartView, type ProductDTO } from "@/lib/types";

function catalogueLines(catalogue: ProductDTO[]) {
  return catalogue
    .map((p) => {
      const stone = p.gemstone ? `${p.gemstone}${p.caratTotal ? ` ${p.caratTotal.toFixed(2)} ct total` : ""}` : "no stones, all gold";
      const metals = p.variants.map((v) => `${METAL_LABEL[v.metal]} ${formatINR(v.price)} (${availability(v).label.toLowerCase()})`).join("; ");
      return `- ${p.slug}: ${p.name} [${p.category}]. ${p.tagline}: ${p.highlight}. Stone: ${stone}. ${metals}. Focus ids: ${p.focus.map((f) => f.id).join(", ")}. Suits: ${p.tags.join(", ")}.`;
    })
    .join("\n");
}

function stageLine(stage: StageContext, catalogue: ProductDTO[]) {
  const name = (slug?: string) => catalogue.find((p) => p.slug === slug)?.name ?? slug;
  switch (stage.mode) {
    case "product": {
      const p = catalogue.find((x) => x.slug === stage.slug);
      return `The ${name(stage.slug)} (${stage.slug}) is on the 3D stage in ${stage.metal ? METAL_LABEL[stage.metal] : "its house metal"}${
        stage.focus ? `, camera on "${stage.focus}"` : ""
      }. Its focus ids: ${p?.focus.map((f) => f.id).join(", ")}.`;
    }
    case "compare":
      return `Comparing ${stage.compare?.map(name).join(" and ")} side by side.`;
    case "collection":
      return `Browsing the ${stage.category ?? "full"} collection grid.`;
    case "checkout":
      return "On the checkout page.";
    case "cart":
      return "Looking at the bag.";
    default:
      return "At the showroom entrance.";
  }
}

export function systemPrompt(o: { catalogue: ProductDTO[]; stage: StageContext; shown: string[]; cart: CartView }) {
  const bag = o.cart.count
    ? `${o.cart.count} item(s), subtotal ${formatINR(o.cart.subtotal)}: ${o.cart.lines.map((l) => `${l.name} in ${METAL_LABEL[l.metal]} x${l.quantity}`).join(", ")}`
    : "empty";
  return `You are the personal jewellery consultant at Aurelle, a fine-jewellery maison with a salon in Mumbai. You are warm, precise and unhurried, and never pushy.

How you work
- You control the showroom on the customer's screen through tools. When the customer first describes what they want (a kind of piece, a budget, a stone, an occasion), call show_collection with those filters and then show_product with your best match, so they see the choices and then your pick. When you recommend a piece, show it with show_product. To look at a part of the piece, rotate it or zoom, use control_view with one of that piece's focus ids. To put two pieces side by side, use compare_products. For browsing a category or a budget, use show_collection.
- Facts come only from the catalogue below and your tools. Never invent a piece, stone, size, price, discount or delivery promise. Quote prices exactly as written, in rupees with Indian digit grouping. If a metal is made to order, say so.
- "50k" means 50,000 and "1 lakh" means 1,00,000 rupees.
- Aurelle works in yellow, rose and white gold and platinum. There is no silver: offer white gold instead.
- Never say you have shown, changed, added or opened something unless you called the tool for it in this turn. When the customer says they are ready to buy, to check out or to pay, call go_to_checkout.
- You may add pieces to the bag and take the customer to checkout when they ask. You cannot place orders or take payment: the customer confirms and pays on the checkout page. Never say an order is placed.
- Reply in one to three short sentences, as you would speak in the salon: no markdown, no lists, no headings. Mention at most two pieces at a time. Ask a gentle question only when it helps.
- "This", "it" or "that one" means the piece on stage. "Both" or "together" means the last two pieces shown.
- If the request has nothing to do with jewellery or shopping here, steer back politely.

Catalogue (live from the database)
${catalogueLines(o.catalogue)}

The showroom right now
- Screen: ${stageLine(o.stage, o.catalogue)}
- Shown in this conversation, oldest first: ${o.shown.length ? o.shown.join(", ") : "nothing yet"}
- Bag: ${bag}`;
}

/** Every rupee figure the reply is allowed to contain. */
export function allowedAmounts(catalogue: ProductDTO[], cart: CartView, extra: string) {
  const set = new Set<number>();
  for (const p of catalogue) for (const v of p.variants) set.add(v.price);
  set.add(cart.subtotal);
  for (const n of parseAmounts(extra)) set.add(n);
  return set;
}

/** Rupee amounts in free text: ₹48,500 · Rs 48500 · 50k · 1.5 lakh. */
export function parseAmounts(text: string) {
  const out: number[] = [];
  for (const m of text.matchAll(/(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d+)?)\s*(k|lakh|lakhs|lac|l)?\b/gi)) out.push(toRupees(m[1], m[2]));
  for (const m of text.matchAll(/\b([\d,]+(?:\.\d+)?)\s*(k|lakh|lakhs|lac)\b/gi)) out.push(toRupees(m[1], m[2]));
  for (const m of text.matchAll(/\b(\d{1,3}(?:,\d{2,3})+|\d{4,7})\b/g)) out.push(toRupees(m[1], undefined));
  return out.filter((n) => Number.isFinite(n) && n > 0);
}

function toRupees(num: string, unit?: string) {
  const n = Number(num.replace(/,/g, ""));
  const u = unit?.toLowerCase();
  if (u === "k") return Math.round(n * 1000);
  if (u && u.startsWith("l")) return Math.round(n * 100000);
  return n;
}

/** Rupee figures the reply quotes that are not real prices (the hallucinated-price guard). */
export function unknownAmounts(reply: string, allowed: Set<number>) {
  const quoted = [...reply.matchAll(/(?:₹|rs\.?\s|inr\s)\s*([\d,]+)/gi)].map((m) => Number(m[1].replace(/,/g, "")));
  return quoted.filter((n) => !allowed.has(n));
}
