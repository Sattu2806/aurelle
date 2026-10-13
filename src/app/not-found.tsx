import Link from "next/link";

import { SetStage } from "@/components/stage/StageSlot";

export default function NotFound() {
  return (
    <section className="pe-auto flex min-h-[80dvh] flex-col items-center justify-center px-5 pt-[var(--header-h)] text-center">
      <SetStage mode="other" />
      <p className="eyebrow">Not in the salon</p>
      <h1 className="display mt-4 text-[56px]">This vitrine is empty.</h1>
      <p className="mt-3 text-taupe">The piece you are looking for isn&apos;t here, but your consultant can find something close.</p>
      <Link href="/collections" className="btn btn-ink mt-8">
        The collection
      </Link>
    </section>
  );
}
