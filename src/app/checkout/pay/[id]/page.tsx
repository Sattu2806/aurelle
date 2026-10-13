import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { DemoPay } from "@/components/checkout/DemoPay";
import { OrderSummary } from "@/components/checkout/OrderSummary";
import { SetStage } from "@/components/stage/StageSlot";
import type { Metal } from "@/data/catalogue";
import { getOrder } from "@/server/orders";
import { getSid } from "@/server/session";

export const metadata: Metadata = { title: "Payment" };

export default async function Pay({ params }: { params: Promise<{ id: string }> }) {
  const sid = await getSid();
  const order = sid ? await getOrder((await params).id, sid) : null;
  if (!order) notFound();
  if (order.status !== "pending" || order.paymentMode !== "demo") redirect(`/orders/${order.id}`);
  return (
    <section className="pe-auto relative min-h-[100dvh] pt-[var(--header-h)]">
      <SetStage mode="checkout" />
      <div className="mx-auto grid max-w-[1080px] gap-14 px-5 pb-48 pt-14 sm:px-8 lg:grid-cols-[1fr_1fr]">
        <div>
          <p className="eyebrow">Order {order.number}</p>
          <h1 className="display mt-3 text-[48px] sm:text-[60px]">Payment</h1>
          <div className="mt-8 rounded-[4px] border border-gold-soft/60 bg-gold-pale/40 p-5 text-[14px] leading-relaxed text-taupe">
            <p className="eyebrow !text-gold">Demo mode</p>
            <p className="mt-2">
              No payment provider is configured, so no card is asked for and nothing is charged. With a Stripe test key in
              <code className="mx-1 rounded bg-ivory px-1 text-[12px]">STRIPE_SECRET_KEY</code>
              this step becomes Stripe Checkout in test mode.
            </p>
          </div>
          <div className="mt-8 text-[14px] leading-relaxed text-taupe">
            <p className="eyebrow">Delivering to</p>
            <p className="mt-2">
              {order.name}
              <br />
              {(order.address as { line1: string }).line1}, {(order.address as { city: string }).city}
            </p>
          </div>
          <div className="mt-10">
            <DemoPay orderId={order.id} total={order.total} />
          </div>
        </div>
        <aside className="h-fit rounded-[4px] border border-line bg-ivory/80 p-6">
          <p className="eyebrow">Your order</p>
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
