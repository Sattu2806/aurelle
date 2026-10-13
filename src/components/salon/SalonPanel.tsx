"use client";

import Link from "next/link";
import { useState } from "react";

import { METAL_LABEL, type Metal } from "@/data/catalogue";
import { cn, formatINR } from "@/lib/format";
import { availability, type CartView } from "@/lib/types";
import { useSalon } from "@/store/salon";
import { useShowroom } from "@/store/showroom";

import { METAL_SWATCH } from "../stage/materials";

/** The card beside a piece the consultant has lifted out: price, metals, the bag. */
export function SalonPanel() {
  const presented = useSalon((s) => s.presented);
  const p = useShowroom((s) => s.catalogue.find((x) => x.slug === presented?.slug));
  const focus = useShowroom((s) => s.focus);
  const [busy, setBusy] = useState(false);
  if (!presented || !p) return null;
  const v = p.variants.find((x) => x.metal === presented.metal) ?? p.variants[0];
  const av = availability(v);
  const choose = (metal: Metal) => {
    useSalon.getState().present({ slug: p.slug, metal });
    useShowroom.getState().setStage({ mode: "product", slug: p.slug, metal, category: p.category });
  };
  const add = async () => {
    setBusy(true);
    const res = await fetch("/api/cart", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ slug: p.slug, metal: v.metal, quantity: 1 }) });
    if (res.ok) {
      useShowroom.getState().setBag((await res.json()) as CartView);
      useShowroom.getState().showToast("Added to your bag");
      useSalon.getState().gestureNow("nod");
    }
    setBusy(false);
  };
  const close = () => {
    useSalon.getState().present(null);
    useShowroom.getState().setStage({ mode: "home" });
  };
  return (
    <aside
      key={p.slug}
      className="pe-auto fixed right-3 top-[calc(var(--header-h)+8px)] z-40 w-[min(360px,calc(100vw-24px))] rounded-[22px] border border-white/40 bg-[#1b1714]/72 p-4 text-[#f3ece2] shadow-[0_40px_90px_-40px_rgba(0,0,0,0.8)] backdrop-blur-xl sm:right-8 sm:p-6"
      style={{ animation: "word-in 0.9s var(--ease-silk) both" }}
    >
      <div className="flex items-start justify-between gap-4">
        <p className="eyebrow !text-[#c6a56b]">{p.category.replace(/s$/, "")}</p>
        <button onClick={close} className="eyebrow !text-[10px] !text-[#cbbfb1] hover:!text-white" aria-label="Return the piece to its vitrine">
          Return ✕
        </button>
      </div>
      <h2 className="display mt-1 text-[26px] leading-[1.02] sm:mt-2 sm:text-[34px]">{p.name}</h2>
      <p className="display mt-1 hidden text-[18px] italic text-[#cbbfb1] sm:block">{p.tagline}</p>
      <div className="mt-5 flex items-baseline justify-between">
        <p className="text-[20px] tracking-wide">{formatINR(v.price)}</p>
        <p className={cn("text-[11px]", av.inStock ? "text-[#9fc29a]" : "text-[#e0a77a]")}>{av.label}</p>
      </div>
      <div className="mt-5 flex flex-wrap gap-2">
        {p.variants.map((x) => (
          <button
            key={x.metal}
            onClick={() => choose(x.metal)}
            className={cn("flex items-center gap-2 rounded-full border py-1 pl-1 pr-3 text-[11.5px]", x.metal === v.metal ? "border-[#f3ece2]" : "border-white/20 text-[#cbbfb1] hover:border-white/50")}
          >
            <span className="h-5 w-5 rounded-full" style={{ background: METAL_SWATCH[x.metal] }} />
            {METAL_LABEL[x.metal]}
          </button>
        ))}
      </div>
      <div className="mt-5 hidden flex-wrap gap-1.5 sm:flex">
        {p.focus.map((f) => (
          <button
            key={f.id}
            onClick={() => useShowroom.getState().view(p.slug, f.id === "home" ? { op: "reset" } : { op: "focus", target: f.id })}
            className={cn("rounded-full border px-2.5 py-1 text-[11px]", (focus ?? "home") === f.id ? "border-[#c6a56b] text-[#e8cf9c]" : "border-white/15 text-[#cbbfb1] hover:border-white/40")}
          >
            {f.label}
          </button>
        ))}
      </div>
      <div className="mt-6 flex gap-2">
        <button onClick={add} disabled={busy} className="btn btn-gold !h-11 flex-1">
          {busy ? "Adding…" : "Add to bag"}
        </button>
        <Link href={`/products/${p.slug}?metal=${v.metal}`} className="btn !h-11 border border-white/30 !px-4 text-[#f3ece2] hover:bg-white/10">
          Details
        </Link>
      </div>
      <p className="mt-4 hidden text-[11px] text-[#a99c8e] sm:block">Drag to turn it in the light.</p>
    </aside>
  );
}
