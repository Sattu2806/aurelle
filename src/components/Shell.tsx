"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useEffect } from "react";

import type { CartView, ProductDTO } from "@/lib/types";
import { useSalon } from "@/store/salon";
import { useShowroom } from "@/store/showroom";

import { BagDrawer } from "./bag/BagDrawer";
import { Concierge } from "./concierge/Concierge";
import { Footer } from "./Footer";
import { Header } from "./Header";

const Stage = dynamic(() => import("./stage/Stage"), { ssr: false });

/** Everything that survives navigation: the 3D stage, the header, the concierge, the bag. */
export function Shell({ catalogue, bag, children }: { catalogue: ProductDTO[]; bag: CartView; children: React.ReactNode }) {
  // hydrate the store before children read it
  const state = useShowroom.getState();
  if (state.catalogue.length === 0) useShowroom.setState({ catalogue, bag });
  useEffect(() => {
    useShowroom.setState({ catalogue });
    // for the e2e and recording scripts
    (window as unknown as { __showroom?: unknown; __salon?: unknown }).__showroom = useShowroom;
    (window as unknown as { __salon?: unknown }).__salon = useSalon;
  }, [catalogue]);
  // the salon at "/" is its own world; every other page shares the stage
  const salon = usePathname() === "/";
  return (
    <>
      {!salon && <Stage />}
      <Header />
      <div className="relative z-10">
        <main className="pe-none">{children}</main>
        {!salon && <Footer />}
      </div>
      <Concierge />
      <BagDrawer />
    </>
  );
}
