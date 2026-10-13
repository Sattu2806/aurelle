"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { METAL_LABEL, METALS } from "@/data/catalogue";
import { cn, formatINR } from "@/lib/format";

const PRICES = [50000, 100000, 300000, 500000];

function Pill({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={cn("flex-none whitespace-nowrap rounded-full border px-3.5 py-1.5 text-[12px] transition-colors", active ? "border-ink bg-ink text-ivory" : "border-line text-taupe hover:border-taupe hover:text-ink")}
    >
      {children}
    </button>
  );
}

export function Filters() {
  const router = useRouter();
  const path = usePathname();
  const q = useSearchParams();
  const set = (key: string, value: string | null) => {
    const next = new URLSearchParams(q.toString());
    if (value === null || next.get(key) === value) next.delete(key);
    else next.set(key, value);
    const s = next.toString();
    router.replace(`${path}${s ? `?${s}` : ""}`, { scroll: false });
  };
  const metal = q.get("metal");
  const stone = q.get("stone");
  const max = q.get("max");
  const sort = q.get("sort");
  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
      <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 lg:mx-0 lg:flex-wrap lg:px-0">
        {METALS.map((m) => (
          <Pill key={m} active={metal === m} onClick={() => set("metal", m)}>
            {METAL_LABEL[m]}
          </Pill>
        ))}
        <span className="mx-1 w-px flex-none bg-line" />
        <Pill active={stone === "diamond"} onClick={() => set("stone", "diamond")}>
          Diamonds
        </Pill>
        <Pill active={stone === "pearl"} onClick={() => set("stone", "pearl")}>
          Pearls
        </Pill>
        <Pill active={stone === "none"} onClick={() => set("stone", "none")}>
          All gold
        </Pill>
        <span className="mx-1 w-px flex-none bg-line" />
        {PRICES.map((p) => (
          <Pill key={p} active={max === String(p)} onClick={() => set("max", String(p))}>
            Under {formatINR(p)}
          </Pill>
        ))}
      </div>
      <div className="flex items-center gap-3">
        <span className="eyebrow">Sort</span>
        <select
          value={sort ?? "featured"}
          onChange={(e) => set("sort", e.target.value === "featured" ? null : e.target.value)}
          className="rounded-full border border-line bg-transparent px-3 py-1.5 text-[12px] text-taupe outline-none"
          aria-label="Sort"
        >
          <option value="featured">Featured</option>
          <option value="price_asc">Price, low to high</option>
          <option value="price_desc">Price, high to low</option>
        </select>
      </div>
    </div>
  );
}
