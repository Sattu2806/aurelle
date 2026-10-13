import type { Category, Metal } from "@/data/catalogue";

export type { Category, Metal };

export type VariantDTO = {
  metal: Metal;
  sku: string;
  price: number;
  stock: number;
  leadTimeDays: number;
};

export type ProductDTO = {
  slug: string;
  name: string;
  category: Category;
  tagline: string;
  highlight: string;
  description: string;
  story: string;
  gemstone: "diamond" | "pearl" | null;
  caratTotal: number | null;
  specs: { label: string; value: string }[];
  focus: { id: string; label: string }[];
  tags: string[];
  pairsWith: string[];
  featured: boolean;
  variants: VariantDTO[];
  defaultMetal: Metal;
  priceFrom: number;
  model: string;
  images: { hero: Partial<Record<Metal, string>>; detail: string; staged: string };
};

export type CartLine = {
  variantId: string;
  slug: string;
  name: string;
  metal: Metal;
  sku: string;
  price: number;
  quantity: number;
  lineTotal: number;
  image: string;
  stock: number;
  leadTimeDays: number;
};

export type CartView = {
  lines: CartLine[];
  count: number;
  subtotal: number;
};

export function availability(v: Pick<VariantDTO, "stock" | "leadTimeDays">) {
  if (v.stock > 2) return { inStock: true, label: "In stock · ships in 2 days" };
  if (v.stock > 0) return { inStock: true, label: `Only ${v.stock} left · ships in 2 days` };
  return { inStock: false, label: `Made to order · ${v.leadTimeDays} days` };
}
