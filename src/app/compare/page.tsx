import type { Metadata } from "next";
import Link from "next/link";

import { CompareActions } from "@/components/compare/CompareActions";
import { SetStage, StageSlot } from "@/components/stage/StageSlot";
import { CATEGORY_LABEL, METAL_LABEL } from "@/data/catalogue";
import { formatCarat, formatINR } from "@/lib/format";
import { availability, type ProductDTO } from "@/lib/types";
import { getCatalogue } from "@/server/catalogue";

export const metadata: Metadata = { title: "Side by side" };

type Props = { searchParams: Promise<{ items?: string }> };

const row = (label: string, f: (p: ProductDTO) => React.ReactNode) => ({ label, f });

const ROWS = [
  row("Piece", (p) => CATEGORY_LABEL[p.category].replace(/s$/, "")),
  row("From", (p) => formatINR(p.priceFrom)),
  row("Metals", (p) => p.variants.map((v) => `${METAL_LABEL[v.metal]} ${formatINR(v.price)}`).join(" · ")),
  row("Stones", (p) => (p.gemstone ? `${p.gemstone === "pearl" ? "Akoya pearls with diamonds" : "Diamonds"}${p.caratTotal ? `, ${formatCarat(p.caratTotal)}` : ""}` : "None, all 18k gold")),
  row("Availability", (p) => availability(p.variants[0]).label),
  ...[0, 1, 2].map((i) => row("", (p) => (p.specs[i] ? `${p.specs[i].label}: ${p.specs[i].value}` : ""))),
];

export default async function Compare({ searchParams }: Props) {
  const all = await getCatalogue();
  const slugs = ((await searchParams).items ?? "").split(",").filter(Boolean).slice(0, 2);
  const pair = slugs.map((s) => all.find((p) => p.slug === s)).filter((p): p is ProductDTO => !!p);
  if (pair.length < 2) {
    return (
      <section className="pe-auto min-h-[70dvh] px-5 pt-[calc(var(--header-h)+80px)] text-center">
        <SetStage mode="other" />
        <h1 className="display text-[48px]">Choose two pieces</h1>
        <p className="mt-3 text-taupe">Ask your consultant to compare any two pieces, or start from the collection.</p>
        <Link href="/collections" className="btn btn-ink mt-8">
          The collection
        </Link>
      </section>
    );
  }
  const [a, b] = pair;
  return (
    <>
      <SetStage mode="compare" compare={[a.slug, b.slug]} />
      <section className="relative pt-[var(--header-h)]">
        <div className="pe-auto mx-auto max-w-[1480px] px-5 pt-6 text-center sm:px-8">
          <p className="eyebrow">Side by side</p>
          <h1 className="display mt-2 text-[36px] sm:text-[48px]">
            {a.name.split(" ")[0]} <em className="text-gold">&</em> {b.name.split(" ")[0]}
          </h1>
        </div>
        <StageSlot name="compare" className="mx-auto h-[max(300px,calc(100dvh-var(--header-h)-430px))] max-w-[1480px]" />
        <div className="pe-auto mx-auto grid max-w-[1100px] grid-cols-2 gap-6 px-5 text-center sm:px-8">
          {pair.map((p) => (
            <div key={p.slug}>
              <p className="display text-[24px] leading-tight sm:text-[30px]">{p.name}</p>
              <p className="mt-1 text-[13px] italic text-stone">{p.tagline}</p>
              <div className="mt-4">
                <CompareActions slug={p.slug} metal={p.defaultMetal} />
              </div>
            </div>
          ))}
        </div>
      </section>
      <section className="pe-auto relative mt-16 bg-ivory">
        <div className="mx-auto max-w-[1100px] px-5 pb-40 pt-16 sm:px-8">
          <table className="w-full text-left text-[13.5px]">
            <tbody className="divide-y divide-line/80">
              {ROWS.map((r, i) => (
                <tr key={i} className="align-top">
                  <th className="w-[18%] py-4 pr-4 font-normal text-stone">{r.label}</th>
                  <td className="w-[41%] py-4 pr-6">{r.f(a)}</td>
                  <td className="w-[41%] py-4">{r.f(b)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
