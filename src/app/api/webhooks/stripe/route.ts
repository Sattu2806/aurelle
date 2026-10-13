import type Stripe from "stripe";

import { cancelOrder, markPaid } from "@/server/orders";
import { stripe } from "@/server/stripe";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const s = stripe();
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!s || !secret) return Response.json({ error: "stripe not configured" }, { status: 501 });
  let event: Stripe.Event;
  try {
    event = s.webhooks.constructEvent(await req.text(), req.headers.get("stripe-signature") ?? "", secret);
  } catch {
    return Response.json({ error: "bad signature" }, { status: 400 });
  }
  const session = event.data.object as Stripe.Checkout.Session;
  const orderId = session.metadata?.orderId;
  if (!orderId) return Response.json({ received: true });
  switch (event.type) {
    case "checkout.session.completed":
      if (session.payment_status === "paid") await markPaid(orderId);
      break;
    case "checkout.session.async_payment_succeeded":
      await markPaid(orderId);
      break;
    case "checkout.session.expired":
    case "checkout.session.async_payment_failed":
      await cancelOrder(orderId);
      break;
  }
  return Response.json({ received: true });
}
