"use client";

import Link from "next/link";

import { formatINR } from "@/lib/format";
import { useShowroom } from "@/store/showroom";

/** The name card under the piece turning in the entrance vitrine. */
export function VitrineCaption() {
  const slug = useShowroom((s) => s.vitrine);
  const p = useShowroom((s) => s.catalogue.find((x) => x.slug === slug));
  return (
    <div className="pe-auto absolute right-5 top-4 flex justify-end sm:right-8 lg:top-10">
      <Link
        key={p?.slug}
        href={p ? `/products/${p.slug}` : "/collections"}
        className="group flex items-center gap-4 rounded-full border border-line/80 bg-ivory/70 py-2 pl-5 pr-2 backdrop-blur transition-colors hover:border-taupe"
        style={{ animation: "word-in 1.2s var(--ease-silk) both" }}
      >
        <span>
          <span className="display block text-[19px] leading-tight">{p?.name ?? "The collection"}</span>
          <span className="block text-[11px] tracking-wide text-stone">{p ? `from ${formatINR(p.priceFrom)}` : ""}</span>
        </span>
        <span className="grid h-9 w-9 place-items-center rounded-full bg-ink text-ivory transition-transform duration-500 group-hover:translate-x-0.5">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
            <path d="M5 12h14M13 6l6 6-6 6" />
          </svg>
        </span>
      </Link>
    </div>
  );
}
