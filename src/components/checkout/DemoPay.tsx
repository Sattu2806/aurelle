"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { formatINR } from "@/lib/format";
import { useShowroom } from "@/store/showroom";

export function DemoPay({ orderId, total }: { orderId: string; total: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pay = async () => {
    setBusy(true);
    const res = await fetch(`/api/orders/${orderId}/pay`, { method: "POST" });
    if (!res.ok) {
      setError((await res.json().catch(() => ({}))).error ?? "Payment could not be simulated");
      setBusy(false);
      return;
    }
    useShowroom.getState().setBag({ lines: [], count: 0, subtotal: 0 });
    router.push(`/orders/${orderId}?paid=1`);
  };
  return (
    <div>
      <button onClick={pay} disabled={busy} className="btn btn-gold w-full" data-testid="confirm-demo-payment">
        {busy ? "Confirming…" : `Confirm demo payment · ${formatINR(total)}`}
      </button>
      {error && <p className="mt-3 text-sm text-warn">{error}</p>}
    </div>
  );
}
