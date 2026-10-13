import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { BagSync } from "@/components/checkout/BagSync";
import { OrderSummary } from "@/components/checkout/OrderSummary";
import { SetStage } from "@/components/stage/StageSlot";
import type { Metal } from "@/data/catalogue";
import { cn } from "@/lib/format";
import { getOrder, markPaid } from "@/server/orders";
import { getSid } from "@/server/session";
import { stripe } from "@/server/stripe";

export const metadata: Metadata = { title: "Your order" };

const STEPS = [
  ["Order placed", "pending"],
  ["Payment confirmed", "paid"],
  ["At the bench", "paid"],
  ["Delivered", "fulfilled"],
] as const;

export default async function OrderPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ session_id?: string }> }) {
  const sid = await getSid();
  const [{ id }, { session_id }] = await Promise.all([params, searchParams]);
  let order = sid ? await getOrder(id, sid) : null;
  if (!order) notFound();
  // back from Stripe: confirm with Stripe directly, so the page is right even before the webhook lands
  if (order.status === "pending" && order.paymentMode === "stripe" && session_id && session_id === order.stripeSessionId) {
    const s = stripe();
    const session = s ? await s.checkout.sessions.retrieve(session_id).catch(() => null) : null;
    if (session?.payment_status === "paid") order = { ...order, ...(await markPaid(order.id)) };
  }
  const paid = order.status === "paid" || order.status === "fulfilled";
  const reached = (k: string) => k === "pending" || (k === "paid" && paid) || (k === "fulfilled" && order.status === "fulfilled");
  const address = order.address as Record<string, string>;
  return (
    <section className="pe-auto relative min-h-[100dvh] pt-[var(--header-h)]">
      <SetStage mode="order" />
      <BagSync />
      <div className="mx-auto grid max-w-[1080px] gap-14 px-5 pb-48 pt-14 sm:px-8 lg:grid-cols-[1.1fr_1fr]">
        <div>
          <p className="eyebrow">Order {order.number}</p>
          <h1 className="display mt-3 text-[48px] leading-[1.02] sm:text-[60px]">
            {paid ? (
              <>
                Thank you,
                <br />
                <em className="text-gold">{order.name.split(" ")[0]}.</em>
              </>
            ) : order.status === "cancelled" ? (
              "This order was cancelled"
            ) : (
              "Awaiting payment"
            )}
          </h1>
          <p className="mt-6 max-w-md text-[15px] leading-relaxed text-taupe">
            {paid
              ? `Your order ${order.number} is confirmed. Your pieces will be checked under the loupe, boxed in Aurelle lacquer and sent insured to the address below.`
              : "We have kept your pieces aside while the payment completes."}
          </p>
          <ol className="mt-10 space-y-4">
            {STEPS.map(([label, key], i) => (
              <li key={label} className="flex items-center gap-4">
                <span className={cn("grid h-7 w-7 place-items-center rounded-full border text-[11px]", reached(key) && (i < 2 || order.status === "fulfilled") ? "border-gold bg-gold text-ivory" : "border-line text-stone")}>
                  {i + 1}
                </span>
                <span className={cn("text-[14px]", reached(key) && (i < 2 || order.status === "fulfilled") ? "text-ink" : "text-stone")}>{label}</span>
              </li>
            ))}
          </ol>
          <div className="mt-10 text-[14px] leading-relaxed text-taupe">
            <p className="eyebrow">Delivering to</p>
            <p className="mt-2">
              {order.name}
              <br />
              {address.line1}
              {address.line2 ? `, ${address.line2}` : ""}
              <br />
              {address.city}, {address.state} {address.postcode}
            </p>
          </div>
          <div className="mt-10 flex flex-wrap gap-3">
            <Link href="/collections" className="btn btn-line">
              Back to the salon
            </Link>
            <Link href="/orders" className="btn btn-line">
              All your orders
            </Link>
          </div>
        </div>
        <aside className="h-fit rounded-[4px] border border-line bg-ivory/80 p-6">
          <p className="eyebrow">{paid ? `Paid${order.paymentMode === "demo" ? " (demo)" : " (Stripe test mode)"}` : "Your order"}</p>
          <OrderSummary
            lines={order.items.map((i) => ({ key: i.id, slug: i.productSlug, name: i.name, metal: i.metal as Metal, quantity: i.quantity, price: i.unitPrice }))}
            subtotal={order.subtotal}
            shipping={order.shipping}
          />
        </aside>
      </div>
    </section>
  );
}
