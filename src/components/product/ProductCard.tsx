import Image from "next/image";
import Link from "next/link";

import type { Metal } from "@/data/catalogue";
import { cn, formatINR } from "@/lib/format";
import { availability, type ProductDTO } from "@/lib/types";

export function ProductCard({ p, metal, className, priority = false }: { p: ProductDTO; metal?: Metal; className?: string; priority?: boolean }) {
  const m = metal && p.variants.some((v) => v.metal === metal) ? metal : p.defaultMetal;
  const v = p.variants.find((x) => x.metal === m)!;
  const av = availability(v);
  return (
    <Link href={`/products/${p.slug}${m !== p.defaultMetal ? `?metal=${m}` : ""}`} className={cn("group block", className)}>
      <div className="relative aspect-[4/5] overflow-hidden rounded-[3px] bg-sand">
        <Image
          src={p.images.hero[m] ?? p.images.detail}
          alt={p.name}
          fill
          sizes="(min-width: 1024px) 30vw, (min-width: 640px) 45vw, 90vw"
          className="object-cover transition-[transform,opacity] duration-[1.4s] ease-[var(--ease-silk)] group-hover:scale-[1.03] group-hover:opacity-0"
          priority={priority}
        />
        <Image
          src={p.images.staged}
          alt=""
          fill
          sizes="(min-width: 1024px) 30vw, (min-width: 640px) 45vw, 90vw"
          className="scale-[1.06] object-cover opacity-0 transition-[transform,opacity] duration-[1.4s] ease-[var(--ease-silk)] group-hover:scale-100 group-hover:opacity-100"
        />
        {!av.inStock && <span className="eyebrow absolute left-3 top-3 rounded-full bg-ivory/80 px-2.5 py-1 !text-[9px] backdrop-blur">Made to order</span>}
      </div>
      <div className="mt-4 flex items-baseline justify-between gap-4">
        <h3 className="display text-[22px] leading-tight">{p.name}</h3>
        <p className="flex-none text-[13px] text-taupe">{formatINR(v.price)}</p>
      </div>
      <p className="mt-1 text-[13px] italic text-stone">{p.tagline}</p>
    </Link>
  );
}
