import "server-only";

import type { Metal } from "@/data/catalogue";
import type { CartView } from "@/lib/types";

import { db } from "./db";

export const MAX_PER_LINE = 3;

export class CartError extends Error {}

async function cartFor(sid: string) {
  return db.cart.upsert({ where: { sid }, create: { sid }, update: {} });
}

export async function getCartView(sid: string): Promise<CartView> {
  const cart = await db.cart.findUnique({
    where: { sid },
    include: { items: { include: { variant: { include: { product: true } } }, orderBy: { createdAt: "asc" } } },
  });
  const lines = (cart?.items ?? []).map((it) => {
    const v = it.variant;
    return {
      variantId: v.id,
      slug: v.product.slug,
      name: v.product.name,
      metal: v.metal as Metal,
      sku: v.sku,
      price: v.price,
      quantity: it.quantity,
      lineTotal: v.price * it.quantity,
      image: `/images/products/${v.product.slug}/hero-${v.metal}.webp`,
      stock: v.stock,
      leadTimeDays: v.leadTimeDays,
    };
  });
  return {
    lines,
    count: lines.reduce((n, l) => n + l.quantity, 0),
    subtotal: lines.reduce((n, l) => n + l.lineTotal, 0),
  };
}

async function findVariant(slug: string, metal: Metal) {
  const variant = await db.variant.findFirst({ where: { metal, product: { slug } }, include: { product: true } });
  if (!variant) throw new CartError(`${slug} is not made in ${metal}`);
  return variant;
}

/** Adds (or tops up) a line. In-stock pieces are capped at stock; made-to-order pieces at MAX_PER_LINE. */
export async function addToCart(sid: string, slug: string, metal: Metal, quantity = 1) {
  if (!Number.isInteger(quantity) || quantity < 1) throw new CartError("quantity must be a positive whole number");
  const variant = await findVariant(slug, metal);
  const cart = await cartFor(sid);
  const existing = await db.cartItem.findUnique({ where: { cartId_variantId: { cartId: cart.id, variantId: variant.id } } });
  const next = (existing?.quantity ?? 0) + quantity;
  const cap = variant.stock > 0 ? Math.min(variant.stock, MAX_PER_LINE) : MAX_PER_LINE;
  if (next > cap) {
    throw new CartError(
      variant.stock > 0 && variant.stock < MAX_PER_LINE
        ? `only ${variant.stock} of the ${variant.product.name} in ${metal} are in stock`
        : `at most ${MAX_PER_LINE} of one piece per order`,
    );
  }
  await db.cartItem.upsert({
    where: { cartId_variantId: { cartId: cart.id, variantId: variant.id } },
    create: { cartId: cart.id, variantId: variant.id, quantity: next },
    update: { quantity: next },
  });
  return getCartView(sid);
}

export async function setQuantity(sid: string, variantId: string, quantity: number) {
  const cart = await cartFor(sid);
  if (quantity <= 0) {
    await db.cartItem.deleteMany({ where: { cartId: cart.id, variantId } });
    return getCartView(sid);
  }
  const variant = await db.variant.findUnique({ where: { id: variantId } });
  if (!variant) throw new CartError("unknown item");
  const cap = variant.stock > 0 ? Math.min(variant.stock, MAX_PER_LINE) : MAX_PER_LINE;
  await db.cartItem.updateMany({ where: { cartId: cart.id, variantId }, data: { quantity: Math.min(quantity, cap) } });
  return getCartView(sid);
}

export async function removeFromCart(sid: string, slug: string, metal?: Metal) {
  const cart = await cartFor(sid);
  const res = await db.cartItem.deleteMany({
    where: { cartId: cart.id, variant: { product: { slug }, ...(metal ? { metal } : {}) } },
  });
  if (res.count === 0) throw new CartError(`${slug} is not in the bag`);
  return getCartView(sid);
}

export async function clearCart(sid: string) {
  await db.cartItem.deleteMany({ where: { cart: { sid } } });
}
