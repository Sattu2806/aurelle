"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef } from "react";

import type { UIAction } from "@/lib/concierge-protocol";
import { useSalon } from "@/store/salon";
import { useShowroom } from "@/store/showroom";

import { collectionUrl } from "./labels";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function until(test: () => boolean, ms: number) {
  const t0 = performance.now();
  while (!test() && performance.now() - t0 < ms) await wait(60);
}

/**
 * Plays the concierge's actions one after another, paced so each change can be seen:
 * the grid assembles, then the piece arrives, then the camera moves.
 */
export function useActionRunner() {
  const router = useRouter();
  const pathname = usePathname();
  const path = useRef(pathname);
  useEffect(() => {
    path.current = pathname;
  }, [pathname]);
  const queue = useRef<UIAction[]>([]);
  const running = useRef(false);

  /** Inside the salon nothing navigates: the room itself answers. */
  const inRoom = useCallback(async (a: UIAction) => {
    const st = useShowroom.getState();
    const salon = useSalon.getState();
    const product = (slug: string) => st.catalogue.find((p) => p.slug === slug);
    // she gestures towards the side the piece lives on (her left is the room's right)
    const towards = (slugs: string[]) => {
      const xs = slugs.map((s) => salon.vitrines[s]?.x ?? 0);
      const mean = xs.reduce((n, x) => n + x, 0) / Math.max(1, xs.length);
      salon.gestureNow(Math.abs(mean) < 0.5 ? "present-front" : mean > 0 ? "present-left" : "present-right");
    };
    switch (a.type) {
      case "home":
        salon.present(null);
        salon.setHighlight([]);
        st.setStage({ mode: "home" });
        await wait(700);
        return true;
      case "collection":
        salon.present(null);
        salon.setHighlight(a.slugs);
        st.setStage({ mode: "collection", category: a.filter.category });
        towards(a.slugs);
        await wait(2200);
        return true;
      case "product": {
        const p = product(a.slug);
        towards([a.slug]);
        await wait(500);
        salon.setHighlight([]);
        salon.present({ slug: a.slug, metal: a.metal ?? p?.defaultMetal ?? "yellow" });
        st.setStage({ mode: "product", slug: a.slug, metal: a.metal ?? p?.defaultMetal, category: p?.category });
        await wait(1500);
        return true;
      }
      case "metal":
        if (salon.presented?.slug === a.slug) salon.present({ slug: a.slug, metal: a.metal });
        else salon.present({ slug: a.slug, metal: a.metal });
        st.setStage({ mode: "product", slug: a.slug, metal: a.metal, category: product(a.slug)?.category });
        await wait(700);
        return true;
      case "view":
        st.view(a.slug, a);
        await wait(a.op === "focus" ? 1300 : 800);
        return true;
      case "compare":
        salon.gestureNow("present-front");
        salon.setHighlight([]);
        salon.setCompare(a.slugs);
        st.setStage({ mode: "compare", compare: a.slugs });
        await wait(1600);
        return true;
      case "bag":
        salon.gestureNow("nod");
        return false; // the bag itself is the same everywhere
      default:
        return false;
    }
  }, []);

  const exec = useCallback(
    async (a: UIAction) => {
      const st = useShowroom.getState();
      if (st.world === "salon" && (await inRoom(a))) return;
      switch (a.type) {
        case "home":
          router.push("/");
          await wait(900);
          return;
        case "collection":
          router.push(collectionUrl(a.filter), { scroll: true });
          await until(() => useShowroom.getState().stage.mode === "collection", 2500);
          await wait(1300);
          return;
        case "product": {
          const url = `/products/${a.slug}${a.metal ? `?metal=${a.metal}` : ""}`;
          if (path.current === `/products/${a.slug}`) router.replace(url, { scroll: false });
          else router.push(url, { scroll: true });
          await until(() => useShowroom.getState().stage.slug === a.slug, 3000);
          await wait(1100);
          return;
        }
        case "metal":
          st.setMetal(a.slug, a.metal);
          if (path.current === `/products/${a.slug}`) router.replace(`/products/${a.slug}?metal=${a.metal}`, { scroll: false });
          await wait(600);
          return;
        case "view":
          st.view(a.slug, a);
          st.setQuiet(true);
          await wait(a.op === "focus" ? 1400 : 900);
          return;
        case "compare":
          router.push(`/compare?items=${a.slugs.join(",")}`, { scroll: true });
          await until(() => useShowroom.getState().stage.mode === "compare", 3000);
          await wait(1200);
          return;
        case "bag":
          st.setBag(a.cart);
          if (a.open) st.openBag(true);
          else st.showToast("Added to your bag");
          await wait(700);
          return;
        case "checkout":
          router.push("/checkout");
          await wait(800);
          return;
      }
    },
    [router, inRoom],
  );

  const pump = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    while (queue.current.length) {
      const next = queue.current.shift()!;
      try {
        await exec(next);
      } catch (e) {
        console.error("[concierge] action failed", e);
      }
    }
    running.current = false;
  }, [exec]);

  return useCallback(
    (a: UIAction) => {
      queue.current.push(a);
      void pump();
    },
    [pump],
  );
}
