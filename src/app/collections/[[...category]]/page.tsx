import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { Filters } from "@/components/collection/Filters";
import { ProductCard } from "@/components/product/ProductCard";
import { SetStage } from "@/components/stage/StageSlot";
import { CATEGORIES, CATEGORY_LABEL, METALS, type Category, type Metal } from "@/data/catalogue";
import { formatINR } from "@/lib/format";
import { getCatalogue, searchProducts } from "@/server/catalogue";

type Props = {
  params: Promise<{ category?: string[] }>;
  searchParams: Promise<{ metal?: string; stone?: string; max?: string; min?: string; sort?: string; for?: string }>;
};

const INTRO: Record<Category | "all", string> = {
  all: "Every piece in the salon, from an everyday pendant to the Heure watch.",
  necklaces: "Pendants on fine cable chains: a sunburst in gold, a pear diamond in a halo.",
  rings: "A one-carat solitaire in six claws, and the half-eternity band that sits beside it.",
  earrings: "Akoya pearls under a point of light, and the everyday diamond stud.",
  bracelets: "Forty diamonds in an unbroken line, and Aurora's rays around the wrist.",
  watches: "The Heure 34: mother-of-pearl, four diamonds, an automatic heart.",
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const c = (await params).category?.[0];
  return { title: c && CATEGORIES.includes(c as Category) ? CATEGORY_LABEL[c as Category] : "The collection" };
}

export default async function Collection({ params, searchParams }: Props) {
  const [{ category: seg }, q] = await Promise.all([params, searchParams]);
  if (seg && (seg.length > 1 || !CATEGORIES.includes(seg[0] as Category))) notFound();
  const category = seg?.[0] as Category | undefined;
  const metal = METALS.includes(q.metal as Metal) ? (q.metal as Metal) : undefined;
  const gemstone = ["diamond", "pearl", "none"].includes(q.stone ?? "") ? (q.stone as "diamond" | "pearl" | "none") : undefined;
  const maxPrice = Number(q.max) > 0 ? Number(q.max) : undefined;
  const minPrice = Number(q.min) > 0 ? Number(q.min) : undefined;
  const sort = q.sort === "price_asc" || q.sort === "price_desc" ? q.sort : "featured";
  const tag = q.for?.slice(0, 40);
  const pieces = searchProducts(await getCatalogue(), { category, metal, gemstone, maxPrice, minPrice, sort, tag });

  return (
    <>
      <SetStage mode="collection" category={category} />
      <section className="pe-auto relative min-h-[100dvh] pt-[var(--header-h)]">
        <div className="mx-auto max-w-[1480px] px-5 pb-40 pt-14 sm:px-8">
          <nav className="eyebrow flex flex-wrap gap-x-5 gap-y-2">
            <Link href="/collections" className={category ? "link-underline" : "text-ink"}>
              All
            </Link>
            {CATEGORIES.map((c) => (
              <Link key={c} href={`/collections/${c}`} className={c === category ? "text-ink" : "link-underline"}>
                {CATEGORY_LABEL[c]}
              </Link>
            ))}
          </nav>
          <div className="mt-10 flex flex-wrap items-end justify-between gap-6">
            <h1 className="display text-[56px] sm:text-[80px]" style={{ animation: "word-in 1s var(--ease-silk) both" }}>
              {category ? CATEGORY_LABEL[category] : "The collection"}
            </h1>
            <p className="max-w-sm pb-3 text-[15px] leading-relaxed text-taupe">{INTRO[category ?? "all"]}</p>
          </div>
          <div className="hairline mt-10" />
          <div className="mt-6">
            <Suspense>
              <Filters />
            </Suspense>
          </div>
          <p className="eyebrow mt-8">
            {pieces.length} {pieces.length === 1 ? "piece" : "pieces"}
            {tag ? ` for ${tag}` : ""}
            {maxPrice ? ` under ${formatINR(maxPrice)}` : ""}
          </p>
          {pieces.length ? (
            <div className="mt-8 grid gap-x-6 gap-y-14 sm:grid-cols-2 lg:grid-cols-3">
              {pieces.map((p, i) => (
                <div key={p.slug} style={{ animation: `word-in 1.1s var(--ease-silk) ${0.08 * i}s both` }}>
                  <ProductCard p={p} metal={metal} priority={i < 3} />
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-16 max-w-lg">
              <p className="display text-[30px]">Nothing in the salon matches all of that.</p>
              <p className="mt-3 text-taupe">Loosen a filter, or ask your consultant for the closest piece.</p>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
