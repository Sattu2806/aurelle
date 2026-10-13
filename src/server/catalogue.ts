import "server-only";

import { cache } from "react";

import { CATALOGUE, productImages, type Category, type Metal } from "@/data/catalogue";
import type { ProductDTO } from "@/lib/types";

import { db } from "./db";

type Row = Awaited<ReturnType<typeof load>>[number];

async function load() {
  return db.product.findMany({ include: { variants: true }, orderBy: { sortOrder: "asc" } });
}

const METAL_ORDER: Metal[] = ["yellow", "white", "rose", "platinum"];

function metalOrder(slug: string): Metal[] {
  return CATALOGUE.find((c) => c.slug === slug)?.variants.map((v) => v.metal) ?? METAL_ORDER;
}

function toDTO(p: Row): ProductDTO {
  // variants keep the catalogue's order, which leads with the house metal
  const order = metalOrder(p.slug);
  const variants = [...p.variants]
    .sort((a, b) => order.indexOf(a.metal as Metal) - order.indexOf(b.metal as Metal))
    .map((v) => ({ metal: v.metal as Metal, sku: v.sku, price: v.price, stock: v.stock, leadTimeDays: v.leadTimeDays }));
  return {
    slug: p.slug,
    name: p.name,
    category: p.category as Category,
    tagline: p.tagline,
    highlight: p.highlight,
    description: p.description,
    story: p.story,
    gemstone: (p.gemstone as ProductDTO["gemstone"]) ?? null,
    caratTotal: p.caratTotal,
    specs: p.specs as ProductDTO["specs"],
    focus: p.focus as ProductDTO["focus"],
    tags: p.tags,
    pairsWith: p.pairsWith,
    featured: p.featured,
    variants,
    defaultMetal: variants[0]?.metal ?? "yellow",
    priceFrom: Math.min(...variants.map((v) => v.price)),
    model: `/models/${p.slug}.glb`,
    images: productImages(p.slug, variants.map((v) => v.metal)),
  };
}

/** The whole catalogue, once per request. Nine pieces: small enough to hand to every page. */
export const getCatalogue = cache(async (): Promise<ProductDTO[]> => {
  const rows = await load();
  return rows.map(toDTO);
});

export async function getProduct(slug: string) {
  return (await getCatalogue()).find((p) => p.slug === slug) ?? null;
}

export type SearchFilters = {
  query?: string;
  category?: Category;
  metal?: Metal;
  gemstone?: "diamond" | "pearl" | "none";
  minPrice?: number;
  maxPrice?: number;
  occasion?: string;
  /** only pieces tagged for this occasion or recipient ("anniversary", "everyday", "for her") */
  tag?: string;
  sort?: "featured" | "price_asc" | "price_desc";
};

const words = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2);

/** Filter on facts, then rank by how well the words match. Prices are per metal when a metal is given. */
export function searchProducts(all: ProductDTO[], f: SearchFilters) {
  const q = words(`${f.query ?? ""} ${f.occasion ?? ""}`);
  const out = all
    .filter((p) => !f.category || p.category === f.category)
    .filter((p) => !f.tag || p.tags.some((t) => t.toLowerCase().startsWith(f.tag!.toLowerCase())))
    .filter((p) => !f.metal || p.variants.some((v) => v.metal === f.metal))
    .filter((p) => {
      if (!f.gemstone) return true;
      if (f.gemstone === "none") return p.gemstone === null;
      return p.gemstone === f.gemstone || (f.gemstone === "diamond" && (p.caratTotal ?? 0) > 0 && p.gemstone !== null);
    })
    .map((p) => {
      const prices = p.variants.filter((v) => !f.metal || v.metal === f.metal).map((v) => v.price);
      return { p, price: Math.min(...prices) };
    })
    .filter(({ price }) => (f.maxPrice == null || price <= f.maxPrice) && (f.minPrice == null || price >= f.minPrice))
    .map(({ p, price }) => {
      const hay = words(`${p.name} ${p.tagline} ${p.description} ${p.tags.join(" ")} ${p.category} ${p.gemstone ?? "gold"}`);
      const score = q.reduce((s, w) => s + (hay.some((h) => h.startsWith(w) || w.startsWith(h)) ? 1 : 0), 0);
      return { p, price, score };
    });
  out.sort((a, b) => {
    if (f.sort === "price_asc") return a.price - b.price;
    if (f.sort === "price_desc") return b.price - a.price;
    return b.score - a.score || Number(b.p.featured) - Number(a.p.featured);
  });
  return out.map((x) => x.p);
}
