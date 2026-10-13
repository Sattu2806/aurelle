import type { Metadata } from "next";
import Link from "next/link";

import { CheckoutForm } from "@/components/checkout/CheckoutForm";
import { OrderSummary } from "@/components/checkout/OrderSummary";
import { SetStage } from "@/components/stage/StageSlot";
import { getCartView } from "@/server/cart";
import { shippingFor } from "@/server/orders";
import { getSid } from "@/server/session";
import { paymentMode } from "@/server/stripe";

export const metadata: Metadata = { title: "Checkout" };

export default async function Checkout({ searchParams }: { searchParams: Promise<{ cancelled?: string }> }) {
  const sid = await getSid();
  const cart = sid ? await getCartView(sid) : { lines: [], count: 0, subtotal: 0 };
  const { cancelled } = await searchParams;
  return (
    <section className="pe-auto relative min-h-[100dvh] pt-[var(--header-h)]">
      <SetStage mode="checkout" />
      <div className="mx-auto max-w-[1180px] px-5 pb-48 pt-14 sm:px-8">
        <p className="eyebrow">Checkout</p>
        <h1 className="display mt-3 text-[48px] sm:text-[64px]">Your details</h1>
        {cancelled && <p className="mt-4 text-sm text-warn">Payment was cancelled. Your bag is just as you left it.</p>}
        {cart.count === 0 ? (
          <div className="mt-12">
            <p className="text-taupe">Your bag is empty.</p>
            <Link href="/collections" className="btn btn-ink mt-6">
              The collection
            </Link>
          </div>
        ) : (
          <div className="mt-12 grid gap-14 lg:grid-cols-[1.2fr_1fr]">
            <CheckoutForm mode={paymentMode()} disabled={cart.count === 0} />
            <aside className="h-fit rounded-[4px] border border-line bg-ivory/80 p-6 lg:sticky lg:top-[calc(var(--header-h)+24px)]">
              <p className="eyebrow">Your order</p>
              <OrderSummary
                lines={cart.lines.map((l) => ({ key: l.variantId, slug: l.slug, name: l.name, metal: l.metal, quantity: l.quantity, price: l.price }))}
                subtotal={cart.subtotal}
                shipping={shippingFor(cart.subtotal)}
              />
            </aside>
          </div>
        )}
      </div>
    </section>
  );
}
