import Link from "next/link";

import { CATEGORIES, CATEGORY_LABEL } from "@/data/catalogue";

export function Footer() {
  return (
    <footer className="pe-auto relative z-10 bg-velvet text-[#d9cfc2]">
      <div className="mx-auto grid max-w-[1480px] gap-12 px-6 pb-36 pt-20 sm:px-8 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div>
          <p className="display text-[34px] tracking-[0.42em] text-[#f3ece2]">AURELLE</p>
          <p className="mt-4 max-w-sm text-sm leading-relaxed text-[#a99c8e]">
            Fine jewellery cut, set and polished at our atelier in Kala Ghoda, Mumbai. Every piece on this site is modelled and
            photographed from the same 3D file you can turn in your hands.
          </p>
        </div>
        <div>
          <p className="eyebrow !text-[#8f8273]">Collections</p>
          <ul className="mt-4 space-y-2 text-sm">
            {CATEGORIES.map((c) => (
              <li key={c}>
                <Link href={`/collections/${c}`} className="link-underline hover:text-white">
                  {CATEGORY_LABEL[c]}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <p className="eyebrow !text-[#8f8273]">The salon</p>
          <ul className="mt-4 space-y-2 text-sm">
            <li>
              <Link href="/collections" className="link-underline hover:text-white">
                All pieces
              </Link>
            </li>
            <li>
              <Link href="/orders" className="link-underline hover:text-white">
                Your orders
              </Link>
            </li>
            <li>Complimentary resizing within 60 days</li>
            <li>Insured delivery across India</li>
          </ul>
        </div>
        <div>
          <p className="eyebrow !text-[#8f8273]">Your consultant</p>
          <p className="mt-4 text-sm leading-relaxed text-[#a99c8e]">
            Ask in your own words. The consultant searches the catalogue, shows you pieces in 3D, compares them and fills your bag.
            Payment is always yours to confirm.
          </p>
        </div>
      </div>
      <div className="border-t border-white/10">
        <p className="mx-auto max-w-[1480px] px-6 py-6 text-[11px] leading-relaxed tracking-wide text-[#7d7165] sm:px-8">
          Aurelle is a fictional maison, built by Sattu Studio as a demonstration of AI-led commerce. Prices are in Indian rupees.
          Payments run in Stripe test mode; no real orders are fulfilled.
        </p>
      </div>
    </footer>
  );
}
