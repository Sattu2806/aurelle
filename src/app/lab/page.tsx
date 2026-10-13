import { notFound } from "next/navigation";
import { Suspense } from "react";

import { Lab } from "@/components/salon/Lab";

/** Development view of the salon from fixed cameras (/lab?shot=greet|wide|outside|face). */
export default function LabPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <Suspense>
      <Lab />
    </Suspense>
  );
}
