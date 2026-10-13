import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { SetStage } from "@/components/stage/StageSlot";
import { METAL_LABEL, type Metal } from "@/data/catalogue";
import { cn, formatINR } from "@/lib/format";
import { db } from "@/server/db";

export const metadata: Metadata = { title: "The salon", robots: { index: false } };

/** Staff view: orders, stock, and what the concierge did. Open in development; needs SALON_KEY in production. */
export default async function Salon({ searchParams }: { searchParams: Promise<{ key?: string }> }) {
  const { key } = await searchParams;
  const required = process.env.SALON_KEY;
  if (required ? key !== required : process.env.NODE_ENV === "production") notFound();

  const [orders, variants, turns, stats] = await Promise.all([
    db.order.findMany({ orderBy: { createdAt: "desc" }, take: 20, include: { items: true } }),
    db.variant.findMany({ include: { product: true }, orderBy: [{ product: { sortOrder: "asc" } }, { sku: "asc" }] }),
    db.conciergeTurn.findMany({ orderBy: { createdAt: "desc" }, take: 30 }),
    db.conciergeTurn.groupBy({ by: ["provider"], _count: true, _avg: { latencyMs: true, inputTokens: true, outputTokens: true } }),
  ]);
  const paid = orders.filter((o) => o.status === "paid" || o.status === "fulfilled");

  return (
    <section className="pe-auto relative min-h-[100dvh] bg-ivory pt-[var(--header-h)]">
      <SetStage mode="other" />
      <div className="mx-auto max-w-[1300px] px-5 pb-48 pt-12 sm:px-8">
        <p className="eyebrow">Staff only</p>
        <h1 className="display mt-2 text-[52px]">The salon</h1>

        <div className="mt-10 grid gap-4 sm:grid-cols-4">
          {[
            ["Orders paid", String(paid.length)],
            ["Revenue (test)", formatINR(paid.reduce((n, o) => n + o.total, 0))],
            ["Concierge turns", String(stats.reduce((n, s) => n + s._count, 0))],
            ["Pieces made to order", String(variants.filter((v) => v.stock === 0).length)],
          ].map(([k, v]) => (
            <div key={k} className="rounded-[4px] border border-line p-5">
              <p className="eyebrow">{k}</p>
              <p className="display mt-2 text-[34px]">{v}</p>
            </div>
          ))}
        </div>

        <h2 className="display mt-16 text-[32px]">Concierge</h2>
        <div className="mt-4 flex flex-wrap gap-3 text-[12px] text-taupe">
          {stats.map((s) => (
            <span key={s.provider} className="rounded-full border border-line px-3 py-1">
              {s.provider}: {s._count} turns · {Math.round(s._avg.latencyMs ?? 0)} ms avg
              {s._avg.inputTokens ? ` · ${Math.round(s._avg.inputTokens)} in / ${Math.round(s._avg.outputTokens ?? 0)} out tokens` : ""}
            </span>
          ))}
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-[12.5px]">
            <thead className="eyebrow">
              <tr>
                <th className="py-2 pr-4 font-normal">When</th>
                <th className="py-2 pr-4 font-normal">Customer said</th>
                <th className="py-2 pr-4 font-normal">Consultant replied</th>
                <th className="py-2 pr-4 font-normal">Actions</th>
                <th className="py-2 font-normal">Provider · ms</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/70 align-top">
              {turns.map((t) => (
                <tr key={t.id}>
                  <td className="whitespace-nowrap py-3 pr-4 text-stone">{t.createdAt.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</td>
                  <td className="py-3 pr-4">{t.message}</td>
                  <td className="max-w-[420px] py-3 pr-4 text-taupe">{t.reply}</td>
                  <td className="py-3 pr-4">
                    {(t.actions as { type: string; slug?: string; op?: string; target?: string }[]).map((a, i) => (
                      <span key={i} className="mb-1 mr-1 inline-block rounded-full bg-gold-pale/60 px-2 py-0.5 text-[10.5px] text-gold">
                        {[a.type, a.slug, a.op, a.target].filter(Boolean).join(" · ")}
                      </span>
                    ))}
                  </td>
                  <td className="whitespace-nowrap py-3 text-stone">
                    {t.provider} · {t.latencyMs}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-16 grid gap-14 lg:grid-cols-2">
          <div>
            <h2 className="display text-[32px]">Orders</h2>
            <ul className="mt-4 divide-y divide-line/70 border-y border-line/70 text-[13px]">
              {orders.map((o) => (
                <li key={o.id} className="flex justify-between gap-4 py-3">
                  <span>
                    {o.number} · {o.name}
                    <span className="block text-stone">{o.items.map((i) => `${i.name} (${METAL_LABEL[i.metal as Metal]}) ×${i.quantity}`).join(", ")}</span>
                  </span>
                  <span className="text-right">
                    {formatINR(o.total)}
                    <span className={cn("block text-[11px]", o.status === "paid" ? "text-ok" : "text-stone")}>
                      {o.status} · {o.paymentMode}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className="display text-[32px]">Stock</h2>
            <table className="mt-4 w-full text-left text-[13px]">
              <tbody className="divide-y divide-line/70">
                {variants.map((v) => (
                  <tr key={v.id}>
                    <td className="py-2 pr-4">{v.product.name}</td>
                    <td className="py-2 pr-4 text-stone">{METAL_LABEL[v.metal as Metal]}</td>
                    <td className="py-2 pr-4">{formatINR(v.price)}</td>
                    <td className={cn("py-2 text-right", v.stock === 0 ? "text-warn" : "")}>{v.stock === 0 ? `made to order · ${v.leadTimeDays} d` : v.stock}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
}
