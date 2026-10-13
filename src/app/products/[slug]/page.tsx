import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";

import { METALS, type Metal } from "@/data/catalogue";
import { ProductCard } from "@/components/product/ProductCard";
import { ProductPanel } from "@/components/product/ProductPanel";
import { ViewerControls } from "@/components/product/ViewerControls";
import { SetStage, StageSlot } from "@/components/stage/StageSlot";
import { getCatalogue, getProduct } from "@/server/catalogue";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ metal?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await getProduct((await params).slug);
  return p ? { title: p.name, description: p.description, openGraph: { images: [p.images.hero[p.defaultMetal] ?? p.images.detail] } } : {};
}

export default async function ProductPage({ params, searchParams }: Props) {
  const [{ slug }, { metal: m }] = await Promise.all([params, searchParams]);
  const p = await getProduct(slug);
  if (!p) notFound();
  const metal: Metal = METALS.includes(m as Metal) && p.variants.some((v) => v.metal === m) ? (m as Metal) : p.defaultMetal;
  const all = await getCatalogue();
  const pairs = p.pairsWith.map((s) => all.find((x) => x.slug === s)).filter((x) => x !== undefined);
  const photos = [
    { src: p.images.hero[metal] ?? p.images.detail, alt: `${p.name} in the studio` },
    { src: p.images.detail, alt: `${p.name}, detail` },
    { src: p.images.staged, alt: `${p.name}, styled` },
  ];

  return (
    <>
      <SetStage mode="product" slug={p.slug} metal={metal} category={p.category} />
      <section className="relative pt-[var(--header-h)]">
        <div className="mx-auto grid max-w-[1480px] lg:grid-cols-[minmax(0,1fr)_460px]">
          <StageSlot name="main" className="h-[56vh] lg:sticky lg:top-[var(--header-h)] lg:h-[calc(100dvh-var(--header-h))]">
            <ViewerControls slug={p.slug} />
          </StageSlot>
          <ProductPanel p={p} metal={metal} />
        </div>
      </section>

      <section className="pe-auto relative bg-ivory">
        <div className="mx-auto max-w-[1480px] px-5 py-24 sm:px-8">
          <p className="eyebrow">Photographed in the studio</p>
          <div className="mt-8 grid gap-4 sm:grid-cols-3">
            {photos.map((ph) => (
              <div key={ph.src} className="relative aspect-[4/5] overflow-hidden rounded-[3px] bg-sand">
                <Image src={ph.src} alt={ph.alt} fill sizes="(min-width: 640px) 33vw, 100vw" className="object-cover" />
              </div>
            ))}
          </div>
          <div className="mt-24 grid gap-10 md:grid-cols-[1fr_1.3fr]">
            <h2 className="display text-[40px] sm:text-[52px]">The story</h2>
            <p className="display text-[24px] leading-snug text-taupe sm:text-[28px]">{p.story}</p>
          </div>
          {pairs.length > 0 && (
            <div className="mt-28">
              <div className="flex items-end justify-between">
                <h2 className="display text-[36px]">Pairs well with</h2>
              </div>
              <div className="mt-8 grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
                {pairs.map((x) => (
                  <ProductCard key={x.slug} p={x} />
                ))}
              </div>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
