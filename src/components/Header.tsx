"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { CATEGORIES, CATEGORY_LABEL } from "@/data/catalogue";
import { cn } from "@/lib/format";
import { useSalon } from "@/store/salon";
import { useShowroom } from "@/store/showroom";

export function Header() {
  const count = useShowroom((s) => s.bag.count);
  const openBag = useShowroom((s) => s.openBag);
  const path = usePathname();
  const salon = path === "/";
  const salonPhase = useSalon((s) => s.phase);
  const [scrolled, setScrolled] = useState(false);
  const [menu, setMenu] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 12);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);

  return (
    <header
      className={cn(
        "fixed inset-x-0 top-0 z-40 h-[var(--header-h)] transition-[background,backdrop-filter,border-color,opacity] duration-700",
        salon
          ? "salon-header border-b border-transparent bg-gradient-to-b from-[#120d0a]/70 to-transparent"
          : scrolled || menu
            ? "border-b border-line/70 bg-porcelain/80 backdrop-blur-xl"
            : "border-b border-transparent",
        salon && salonPhase !== "open" && "pointer-events-none opacity-0",
      )}
    >
      <div className="mx-auto grid h-full max-w-[1480px] grid-cols-[1fr_auto_1fr] items-center px-4 sm:px-8">
        <nav className="hidden items-center gap-7 lg:flex">
          {CATEGORIES.map((c) => (
            <Link
              key={c}
              href={`/collections/${c}`}
              className={cn("eyebrow link-underline !text-[10.5px] text-taupe hover:text-ink", path === `/collections/${c}` && "!text-ink")}
            >
              {CATEGORY_LABEL[c]}
            </Link>
          ))}
        </nav>
        <button className="eyebrow flex items-center gap-2 lg:hidden" onClick={() => setMenu((m) => !m)} aria-expanded={menu} aria-label="Menu">
          <span className="relative block h-3 w-5">
            <span className={cn("absolute left-0 top-0 h-px w-5 bg-ink transition-transform duration-500", menu && "translate-y-1.5 rotate-45")} />
            <span className={cn("absolute bottom-0 left-0 h-px w-5 bg-ink transition-transform duration-500", menu && "-translate-y-1.5 -rotate-45")} />
          </span>
        </button>
        <Link href="/" className="group flex flex-col items-center" aria-label="Aurelle, home">
          <span className="display text-[26px] tracking-[0.42em] sm:text-[30px]" style={{ marginRight: "-0.42em" }}>
            AURELLE
          </span>
          <span className="eyebrow -mt-0.5 hidden !text-[8.5px] !tracking-[0.5em] sm:block">Haute joaillerie · Mumbai</span>
        </Link>
        <div className="flex items-center justify-end gap-6">
          <Link href="/orders" className="eyebrow link-underline hidden !text-[10.5px] text-taupe hover:text-ink sm:block">
            Orders
          </Link>
          <button onClick={() => openBag(true)} className="eyebrow flex items-center gap-2 !text-[10.5px] text-ink" aria-label={`Bag, ${count} items`}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden>
              <path d="M5 8h14l-1.2 12.2a1 1 0 0 1-1 .8H7.2a1 1 0 0 1-1-.8L5 8Z" />
              <path d="M9 10V6.5a3 3 0 0 1 6 0V10" />
            </svg>
            <span className="hidden sm:inline">Bag</span>
            <span className={cn("grid h-5 min-w-5 place-items-center rounded-full px-1 text-[10px] tracking-normal transition-colors", count ? "bg-ink text-ivory" : "bg-sand text-stone")}>
              {count}
            </span>
          </button>
        </div>
      </div>
      <div
        className={cn(
          "overflow-hidden border-line/70 bg-porcelain/95 backdrop-blur-xl transition-[max-height] duration-700 ease-[var(--ease-silk)] lg:hidden",
          menu ? "max-h-96 border-b" : "max-h-0",
        )}
      >
        <nav className="flex flex-col gap-1 px-6 py-5">
          {CATEGORIES.map((c) => (
            <Link key={c} href={`/collections/${c}`} className="display py-2 text-3xl" onClick={() => setMenu(false)}>
              {CATEGORY_LABEL[c]}
            </Link>
          ))}
          <Link href="/orders" className="eyebrow pt-3" onClick={() => setMenu(false)}>
            Your orders
          </Link>
        </nav>
      </div>
    </header>
  );
}
