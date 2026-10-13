import "server-only";

import { z } from "zod";

import { clearCart, getCartView } from "./cart";
import { db } from "./db";

export const SHIPPING_FREE_FROM = 25000;
export const SHIPPING = 750;

export const ContactSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.email().max(120),
  phone: z.string().trim().max(20).optional().default(""),
  address: z.object({
    line1: z.string().trim().min(3).max(120),
    line2: z.string().trim().max(120).optional().default(""),
    city: z.string().trim().min(2).max(60),
    state: z.string().trim().min(2).max(60),
    postcode: z.string().trim().regex(/^[0-9A-Za-z -]{3,10}$/),
    country: z.string().trim().min(2).max(60).default("India"),
  }),
});
export type Contact = z.infer<typeof ContactSchema>;

export class OrderError extends Error {}

function orderNumber() {
  const d = new Date();
  const ymd = `${d.getFullYear() % 100}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  return `AU-${ymd}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
}

export function shippingFor(subtotal: number) {
  return subtotal >= SHIPPING_FREE_FROM || subtotal === 0 ? 0 : SHIPPING;
}

/** A pending order priced from the database (never from the client), with item snapshots. */
export async function createOrder(sid: string, contact: Contact, paymentMode: "stripe" | "demo") {
  const cart = await getCartView(sid);
  if (cart.lines.length === 0) throw new OrderError("your bag is empty");
  for (const l of cart.lines) {
    if (l.stock > 0 && l.quantity > l.stock) throw new OrderError(`only ${l.stock} of the ${l.name} left`);
  }
  const shipping = shippingFor(cart.subtotal);
  return db.order.create({
    data: {
      number: orderNumber(),
      sid,
      email: contact.email,
      name: contact.name,
      phone: contact.phone || null,
      address: contact.address,
      subtotal: cart.subtotal,
      shipping,
      total: cart.subtotal + shipping,
      paymentMode,
      items: {
        create: cart.lines.map((l) => ({
          variantId: l.variantId,
          productSlug: l.slug,
          name: l.name,
          metal: l.metal,
          sku: l.sku,
          unitPrice: l.price,
          quantity: l.quantity,
        })),
      },
    },
    include: { items: true },
  });
}

/** Idempotent: the webhook and the success page may both call it. Takes stock and empties the bag. */
export async function markPaid(orderId: string) {
  return db.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { id: orderId }, include: { items: true } });
    if (!order) throw new OrderError("unknown order");
    if (order.status !== "pending") return order;
    for (const it of order.items) {
      // in-stock pieces leave the vault; made-to-order pieces go to the bench
      await tx.variant.updateMany({ where: { id: it.variantId, stock: { gte: it.quantity } }, data: { stock: { decrement: it.quantity } } });
    }
    const paid = await tx.order.update({ where: { id: orderId }, data: { status: "paid", paidAt: new Date() }, include: { items: true } });
    await tx.cartItem.deleteMany({ where: { cart: { sid: order.sid } } });
    return paid;
  });
}

export async function cancelOrder(orderId: string) {
  await db.order.updateMany({ where: { id: orderId, status: "pending" }, data: { status: "cancelled" } });
}

export async function getOrder(id: string, sid: string) {
  return db.order.findFirst({ where: { id, sid }, include: { items: true } });
}

export async function listOrders(sid: string) {
  return db.order.findMany({ where: { sid, status: { not: "cancelled" } }, include: { items: true }, orderBy: { createdAt: "desc" } });
}

export { clearCart };
