import Image from "next/image";

import { METAL_LABEL, type Metal } from "@/data/catalogue";
import { formatINR } from "@/lib/format";

type Line = { key: string; slug: string; name: string; metal: Metal; quantity: number; price: number };

export function OrderSummary({ lines, subtotal, shipping }: { lines: Line[]; subtotal: number; shipping: number }) {
  return (
    <div>
      <ul className="divide-y divide-line/70">
        {lines.map((l) => (
          <li key={l.key} className="flex gap-4 py-4">
            <div className="relative h-20 w-16 flex-none overflow-hidden rounded-sm bg-sand">
              <Image src={`/images/products/${l.slug}/hero-${l.metal}.webp`} alt="" fill sizes="64px" className="object-cover" />
            </div>
            <div className="flex-1">
              <p className="display text-[19px] leading-tight">{l.name}</p>
              <p className="mt-1 text-xs text-stone">
                {METAL_LABEL[l.metal]} · {l.quantity} × {formatINR(l.price)}
              </p>
            </div>
            <p className="text-sm">{formatINR(l.price * l.quantity)}</p>
          </li>
        ))}
      </ul>
      <dl className="mt-4 space-y-2 border-t border-line pt-4 text-sm">
        <div className="flex justify-between">
          <dt className="text-stone">Subtotal</dt>
          <dd>{formatINR(subtotal)}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-stone">Insured delivery</dt>
          <dd>{shipping ? formatINR(shipping) : "Complimentary"}</dd>
        </div>
        <div className="flex justify-between border-t border-line pt-3 text-base">
          <dt>Total</dt>
          <dd data-testid="total">{formatINR(subtotal + shipping)}</dd>
        </div>
      </dl>
    </div>
  );
}
