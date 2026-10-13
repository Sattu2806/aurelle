import type { Metadata } from "next";
import Link from "next/link";

import { SetStage } from "@/components/stage/StageSlot";
import { formatINR } from "@/lib/format";
import { listOrders } from "@/server/orders";
import { getSid } from "@/server/session";

export const metadata: Metadata = { title: "Your orders" };

const STATUS: Record<string, string> = { pending: "Awaiting payment", paid: "Paid", fulfilled: "Delivered", cancelled: "Cancelled" };

export default async function Orders() {
  const sid = await getSid();
  const orders = sid ? await listOrders(sid) : [];
  return (
    <section className="pe-auto relative min-h-[100dvh] pt-[var(--header-h)]">
      <SetStage mode="other" />
      <div className="mx-auto max-w-[900px] px-5 pb-48 pt-14 sm:px-8">
        <p className="eyebrow">This browser</p>
        <h1 className="display mt-3 text-[48px] sm:text-[60px]">Your orders</h1>
        {orders.length === 0 ? (
          <p className="mt-8 text-taupe">No orders yet.</p>
        ) : (
          <ul className="mt-10 divide-y divide-line border-y border-line">
            {orders.map((o) => (
              <li key={o.id}>
                <Link href={`/orders/${o.id}`} className="flex flex-wrap items-baseline justify-between gap-4 py-5 hover:text-gold">
                  <span>
                    <span className="display text-[22px]">{o.items.map((i) => i.name).join(", ")}</span>
                    <span className="mt-1 block text-[12px] text-stone">
                      {o.number} · {o.createdAt.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}
                    </span>
                  </span>
                  <span className="text-right text-[14px]">
                    {formatINR(o.total)}
                    <span className="block text-[11px] text-stone">{STATUS[o.status]}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
