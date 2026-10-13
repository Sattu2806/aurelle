"use client";

import { useEffect } from "react";

import type { CartView } from "@/lib/types";
import { useShowroom } from "@/store/showroom";

/** After a payment the server has emptied the bag; bring the header count in line. */
export function BagSync() {
  useEffect(() => {
    fetch("/api/cart")
      .then((r) => r.json())
      .then((b: CartView) => useShowroom.getState().setBag(b))
      .catch(() => {});
  }, []);
  return null;
}
