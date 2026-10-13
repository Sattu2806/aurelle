import { METAL_LABEL, type Metal } from "@/data/catalogue";
import { db } from "@/server/db";
import { ContactSchema, createOrder, OrderError } from "@/server/orders";
import { getSid } from "@/server/session";
import { paymentMode, stripe } from "@/server/stripe";

export const dynamic = "force-dynamic";

/** Creates a pending order priced from the database, then hands off to Stripe (test mode) or the demo payment page. */
export async function POST(req: Request) {
  const sid = await getSid();
  const parsed = ContactSchema.safeParse(await req.json().catch(() => null));
  if (!sid) return Response.json({ error: "no session" }, { status: 401 });
  if (!parsed.success) {
    return Response.json({ error: "Please check your details", fields: parsed.error.issues.map((i) => i.path.join(".")) }, { status: 400 });
  }
  const mode = paymentMode();
  let order;
  try {
    order = await createOrder(sid, parsed.data, mode);
  } catch (e) {
    if (e instanceof OrderError) return Response.json({ error: e.message }, { status: 409 });
    throw e;
  }
  if (mode === "demo") return Response.json({ url: `/checkout/pay/${order.id}`, mode });

  const origin = process.env.NEXT_PUBLIC_SITE_URL || new URL(req.url).origin;
  const s = stripe()!;
  const session = await s.checkout.sessions.create({
    mode: "payment",
    customer_email: order.email,
    client_reference_id: order.id,
    metadata: { orderId: order.id, number: order.number },
    line_items: [
      ...order.items.map((i) => ({
        quantity: i.quantity,
        price_data: {
          currency: "inr",
          unit_amount: i.unitPrice * 100,
          product_data: {
            name: `${i.name}, ${METAL_LABEL[i.metal as Metal]}`,
            images: [`${origin}/images/products/${i.productSlug}/hero-${i.metal}.webp`],
          },
        },
      })),
      ...(order.shipping
        ? [{ quantity: 1, price_data: { currency: "inr", unit_amount: order.shipping * 100, product_data: { name: "Insured delivery" } } }]
        : []),
    ],
    success_url: `${origin}/orders/${order.id}?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/checkout?cancelled=${order.id}`,
  });
  await db.order.update({ where: { id: order.id }, data: { stripeSessionId: session.id } });
  return Response.json({ url: session.url, mode });
}
