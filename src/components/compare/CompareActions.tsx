"use client";

import Link from "next/link";
import { useState } from "react";

import type { Metal } from "@/data/catalogue";
import type { CartView } from "@/lib/types";
import { useShowroom } from "@/store/showroom";

export function CompareActions({ slug, metal }: { slug: string; metal: Metal }) {
  const [busy, setBusy] = useState(false);
  const add = async () => {
    setBusy(true);
    const res = await fetch("/api/cart", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ slug, metal, quantity: 1 }) });
    if (res.ok) {
      useShowroom.getState().setBag((await res.json()) as CartView);
      useShowroom.getState().showToast("Added to your bag");
    }
    setBusy(false);
  };
  return (
    <div className="flex flex-wrap justify-center gap-2">
      <Link href={`/products/${slug}`} className="btn btn-line !h-10 !px-5">
        View
      </Link>
      <button onClick={add} disabled={busy} className="btn btn-ink !h-10 !px-5">
        Add to bag
      </button>
    </div>
  );
}
