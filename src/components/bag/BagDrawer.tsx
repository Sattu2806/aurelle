"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";

import { METAL_LABEL } from "@/data/catalogue";
import { cn, formatINR } from "@/lib/format";
import { availability, type CartView } from "@/lib/types";
import { useShowroom } from "@/store/showroom";

export async function patchLine(variantId: string, quantity: number) {
  const res = await fetch("/api/cart", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ variantId, quantity }) });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "could not update the bag");
  const bag = (await res.json()) as CartView;
  useShowroom.getState().setBag(bag);
  return bag;
}

export function BagLines({ compact = false }: { compact?: boolean }) {
  const bag = useShowroom((s) => s.bag);
  const [busy, setBusy] = useState<string | null>(null);
  const change = async (variantId: string, q: number) => {
    setBusy(variantId);
    try {
      await patchLine(variantId, q);
    } finally {
      setBusy(null);
    }
  };
  if (!bag.lines.length) return <p className="py-10 text-center text-sm text-stone">Your bag is empty.</p>;
  return (
    <ul className="divide-y divide-line/70">
      {bag.lines.map((l) => {
        const av = availability(l);
        return (
          <li key={l.variantId} className={cn("flex gap-4 py-5 transition-opacity", busy === l.variantId && "opacity-50")}>
            <Link href={`/products/${l.slug}?metal=${l.metal}`} className="relative h-24 w-20 flex-none overflow-hidden rounded-sm bg-sand">
              <Image src={l.image} alt={l.name} fill sizes="80px" className="object-cover" />
            </Link>
            <div className="flex min-w-0 flex-1 flex-col">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="display text-[19px] leading-tight">{l.name}</p>
                  <p className="mt-1 text-xs text-stone">{METAL_LABEL[l.metal]}</p>
                </div>
                <p className="text-sm">{formatINR(l.lineTotal)}</p>
              </div>
              <p className={cn("mt-1 text-[11px]", av.inStock ? "text-ok" : "text-warn")}>{av.label}</p>
              {!compact && (
                <div className="mt-auto flex items-center gap-4 pt-2">
                  <div className="flex items-center rounded-full border border-line">
                    <button className="h-7 w-7 text-stone hover:text-ink" onClick={() => change(l.variantId, l.quantity - 1)} aria-label="One fewer">
                      −
                    </button>
                    <span className="w-5 text-center text-xs">{l.quantity}</span>
                    <button className="h-7 w-7 text-stone hover:text-ink" onClick={() => change(l.variantId, l.quantity + 1)} aria-label="One more">
                      +
                    </button>
                  </div>
                  <button className="eyebrow link-underline !text-[10px]" onClick={() => change(l.variantId, 0)}>
                    Remove
                  </button>
                </div>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function BagDrawer() {
  const open = useShowroom((s) => s.bagOpen);
  const openBag = useShowroom((s) => s.openBag);
  const bag = useShowroom((s) => s.bag);
  const toast = useShowroom((s) => s.toast);
  const showToast = useShowroom((s) => s.showToast);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => showToast(null), 3600);
    return () => clearTimeout(id);
  }, [toast, showToast]);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && openBag(false);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [openBag]);

  return (
    <>
      {/* the "added" note under the header */}
      <div
        className={cn(
          "pe-auto fixed right-4 top-[calc(var(--header-h)+10px)] z-40 w-[min(340px,calc(100vw-32px))] rounded-sm border border-line bg-ivory/95 p-4 shadow-[0_20px_60px_-30px_rgba(40,28,16,0.45)] backdrop-blur transition-all duration-700 ease-[var(--ease-silk)] sm:right-8",
          toast ? "translate-y-0 opacity-100" : "pointer-events-none -translate-y-3 opacity-0",
        )}
        role="status"
      >
        <p className="eyebrow">{toast}</p>
        {bag.lines.at(-1) && (
          <div className="mt-3 flex items-center gap-3">
            <div className="relative h-14 w-12 overflow-hidden rounded-sm bg-sand">
              <Image src={bag.lines.at(-1)!.image} alt="" fill sizes="48px" className="object-cover" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="display truncate text-lg leading-tight">{bag.lines.at(-1)!.name}</p>
              <p className="text-xs text-stone">
                {bag.count} in bag · {formatINR(bag.subtotal)}
              </p>
            </div>
            <button className="eyebrow link-underline !text-[10px] text-ink" onClick={() => openBag(true)}>
              View
            </button>
          </div>
        )}
      </div>

      <div
        className={cn("fixed inset-0 z-[60] bg-ink/25 backdrop-blur-[2px] transition-opacity duration-700", open ? "opacity-100" : "pointer-events-none opacity-0")}
        onClick={() => openBag(false)}
        aria-hidden
      />
      <aside
        className={cn(
          "fixed bottom-0 right-0 top-0 z-[61] flex w-[min(440px,100vw)] flex-col bg-ivory transition-[transform,box-shadow,visibility] duration-700 ease-[var(--ease-silk)]",
          open ? "visible translate-x-0 shadow-[-30px_0_80px_-40px_rgba(30,20,10,0.5)]" : "invisible translate-x-full",
        )}
        aria-label="Your bag"
        aria-hidden={!open}
      >
        <div className="flex items-center justify-between border-b border-line px-6 py-5">
          <p className="display text-2xl">Your bag</p>
          <button className="eyebrow link-underline" onClick={() => openBag(false)}>
            Close
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6">
          <BagLines />
        </div>
        <div className="border-t border-line px-6 py-6">
          <div className="flex justify-between text-sm">
            <span className="text-stone">Subtotal</span>
            <span>{formatINR(bag.subtotal)}</span>
          </div>
          <p className="mt-1 text-xs text-stone">Insured delivery is complimentary above ₹25,000.</p>
          <Link
            href="/checkout"
            onClick={() => openBag(false)}
            className={cn("btn btn-ink mt-5 w-full", !bag.count && "pointer-events-none opacity-40")}
            aria-disabled={!bag.count}
          >
            Checkout
          </Link>
        </div>
      </aside>
    </>
  );
}
