"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { CATEGORY_LABEL, METAL_LABEL, type Metal } from "@/data/catalogue";
import { cn, formatCarat, formatINR } from "@/lib/format";
import { availability, type CartView, type ProductDTO } from "@/lib/types";
import { useShowroom } from "@/store/showroom";

import { conciergeBus } from "../concierge/Concierge";
import { METAL_SWATCH } from "../stage/materials";

export function ProductPanel({ p, metal }: { p: ProductDTO; metal: Metal }) {
  const router = useRouter();
  const stageMetal = useShowroom((s) => (s.stage.slug === p.slug ? s.stage.metal : undefined));
  const focus = useShowroom((s) => s.focus);
  const view = useShowroom((s) => s.view);
  const m = stageMetal ?? metal;
  const v = p.variants.find((x) => x.metal === m) ?? p.variants[0];
  const av = availability(v);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const choose = (next: Metal) => {
    useShowroom.getState().setMetal(p.slug, next);
    router.replace(`/products/${p.slug}?metal=${next}`, { scroll: false });
  };

  const add = async () => {
    setAdding(true);
    setError(null);
    try {
      const res = await fetch("/api/cart", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ slug: p.slug, metal: v.metal, quantity: 1 }) });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Could not add to the bag");
      useShowroom.getState().setBag(body as CartView);
      useShowroom.getState().showToast("Added to your bag");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add to the bag");
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="pe-auto px-5 pb-16 pt-6 sm:px-8 lg:pb-40 lg:pl-4 lg:pr-10 lg:pt-16">
      <p className="eyebrow">
        {CATEGORY_LABEL[p.category]}
        {p.caratTotal ? ` · ${formatCarat(p.caratTotal)} ${p.gemstone === "pearl" ? "diamonds" : "total"}` : p.gemstone === null ? " · 18k gold" : ""}
      </p>
      <h1 className="display mt-4 text-[44px] sm:text-[52px]">{p.name}</h1>
      <p className="display mt-2 text-[22px] italic text-taupe">{p.tagline}</p>

      <div className="mt-8 flex items-baseline justify-between">
        <p className="text-[22px] tracking-wide" data-testid="price">
          {formatINR(v.price)}
        </p>
        <p className={cn("text-[12px]", av.inStock ? "text-ok" : "text-warn")}>{av.label}</p>
      </div>
      <p className="mt-1 text-[11px] text-stone">Inclusive of taxes · insured delivery</p>

      <div className="mt-8">
        <p className="eyebrow">Metal · {METAL_LABEL[v.metal]}</p>
        <div className="mt-3 flex flex-wrap gap-3">
          {p.variants.map((x) => (
            <button
              key={x.metal}
              onClick={() => choose(x.metal)}
              className={cn("group flex items-center gap-2 rounded-full border py-1.5 pl-1.5 pr-3.5 text-[12px] transition-colors", x.metal === v.metal ? "border-ink" : "border-line hover:border-taupe")}
              aria-pressed={x.metal === v.metal}
            >
              <span className="h-6 w-6 rounded-full shadow-inner" style={{ background: METAL_SWATCH[x.metal] }} />
              {METAL_LABEL[x.metal]}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-9 flex flex-col gap-3 sm:flex-row">
        <button onClick={add} disabled={adding} className="btn btn-ink flex-1" data-testid="add-to-bag">
          {adding ? "Adding…" : "Add to bag"}
        </button>
        <button onClick={() => conciergeBus.ask(`Tell me more about the ${p.name}`)} className="btn btn-line flex-1">
          Ask the consultant
        </button>
      </div>
      {error && <p className="mt-3 text-sm text-warn">{error}</p>}

      <div className="mt-10">
        <p className="eyebrow">Explore the piece</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {p.focus.map((f) => (
            <button
              key={f.id}
              onClick={() => view(p.slug, f.id === "home" ? { op: "reset" } : { op: "focus", target: f.id })}
              className={cn(
                "rounded-full border px-3 py-1.5 text-[12px] transition-colors",
                (focus ?? "home") === f.id ? "border-gold bg-gold-pale/60 text-gold" : "border-line text-taupe hover:border-taupe hover:text-ink",
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <p className="mt-10 text-[15px] leading-relaxed text-taupe">{p.description}</p>
      <dl className="mt-8 divide-y divide-line/80 border-y border-line/80">
        {p.specs.map((s) => (
          <div key={s.label} className="grid grid-cols-[130px_1fr] gap-4 py-3 text-[13px]">
            <dt className="text-stone">{s.label}</dt>
            <dd>{s.value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-6 text-[12px] leading-relaxed text-stone">
        Complimentary resizing within 60 days · Lifetime cleaning at the Mumbai salon · Delivered in the Aurelle lacquer box
      </p>
    </div>
  );
}
