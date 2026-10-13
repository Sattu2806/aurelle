import { CATEGORY_LABEL, METAL_LABEL } from "@/data/catalogue";
import type { CollectionFilter, UIAction } from "@/lib/concierge-protocol";
import { formatINR } from "@/lib/format";
import type { ProductDTO } from "@/lib/types";

export function collectionUrl(f: CollectionFilter) {
  const q = new URLSearchParams();
  if (f.metal) q.set("metal", f.metal);
  if (f.gemstone) q.set("stone", f.gemstone);
  if (f.maxPrice) q.set("max", String(f.maxPrice));
  if (f.minPrice) q.set("min", String(f.minPrice));
  if (f.occasion) q.set("for", f.occasion);
  const qs = q.toString();
  return `/collections${f.category ? `/${f.category}` : ""}${qs ? `?${qs}` : ""}`;
}

/** The small receipts under each reply: what the concierge actually did. */
export function actionLabel(a: UIAction, catalogue: ProductDTO[]) {
  const name = (slug: string) => catalogue.find((p) => p.slug === slug)?.name.split(" ")[0] ?? slug;
  switch (a.type) {
    case "collection": {
      const what = a.filter.category ? CATEGORY_LABEL[a.filter.category] : "The collection";
      const price = a.filter.maxPrice ? ` under ${formatINR(a.filter.maxPrice)}` : a.filter.minPrice ? ` over ${formatINR(a.filter.minPrice)}` : "";
      const stone = a.filter.gemstone && a.filter.gemstone !== "none" ? ` · ${a.filter.gemstone}s` : "";
      const occasion = a.filter.occasion ? ` · ${a.filter.occasion}` : "";
      return `${what}${stone}${occasion}${price} · ${a.slugs.length}`;
    }
    case "product":
      return `Opened ${catalogue.find((p) => p.slug === a.slug)?.name ?? a.slug}`;
    case "metal":
      return `${METAL_LABEL[a.metal]}`;
    case "view": {
      if (a.op === "focus") {
        const f = catalogue.find((p) => p.slug === a.slug)?.focus.find((x) => x.id === a.target);
        return `Camera · ${f?.label ?? a.target}`;
      }
      if (a.op === "rotate") return `Turned ${a.direction} ${a.degrees}°`;
      if (a.op === "zoom") return a.direction === "in" ? "Closer" : "Further";
      if (a.op === "reset") return "Full view";
      if (a.op === "spin") return "Turntable on";
      return "Turntable off";
    }
    case "compare":
      return `Comparing ${name(a.slugs[0])} & ${name(a.slugs[1])}`;
    case "bag":
      return `Bag · ${a.cart.count} · ${formatINR(a.cart.subtotal)}`;
    case "checkout":
      return "Checkout";
    case "home":
      return "Entrance";
  }
}
