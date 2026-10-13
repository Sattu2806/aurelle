import "server-only";

import Stripe from "stripe";

let client: Stripe | null = null;

/** Stripe in test mode when STRIPE_SECRET_KEY is set; otherwise checkout runs in demo mode. */
export function stripe() {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return null;
  if (key.startsWith("sk_live_")) throw new Error("Aurelle is a demo: use a Stripe test key (sk_test_...)");
  client ??= new Stripe(key);
  return client;
}

export const paymentMode = () => (process.env.STRIPE_SECRET_KEY ? "stripe" : "demo") as "stripe" | "demo";
