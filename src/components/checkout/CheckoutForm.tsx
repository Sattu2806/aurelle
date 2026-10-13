"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { cn } from "@/lib/format";

const FIELDS = [
  { name: "name", label: "Full name", auto: "name", span: 2 },
  { name: "email", label: "Email", auto: "email", type: "email", span: 1 },
  { name: "phone", label: "Phone (optional)", auto: "tel", type: "tel", span: 1, optional: true },
  { name: "address.line1", label: "Address", auto: "address-line1", span: 2 },
  { name: "address.line2", label: "Apartment, floor (optional)", auto: "address-line2", span: 2, optional: true },
  { name: "address.city", label: "City", auto: "address-level2", span: 1 },
  { name: "address.state", label: "State", auto: "address-level1", span: 1 },
  { name: "address.postcode", label: "PIN code", auto: "postal-code", span: 1 },
  { name: "address.country", label: "Country", auto: "country-name", span: 1, value: "India" },
] as const;

export function CheckoutForm({ mode, disabled }: { mode: "stripe" | "demo"; disabled: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bad, setBad] = useState<string[]>([]);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const get = (k: string) => String(f.get(k) ?? "").trim();
    const body = {
      name: get("name"),
      email: get("email"),
      phone: get("phone"),
      address: {
        line1: get("address.line1"),
        line2: get("address.line2"),
        city: get("address.city"),
        state: get("address.state"),
        postcode: get("address.postcode"),
        country: get("address.country") || "India",
      },
    };
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/checkout", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json();
      if (!res.ok) {
        setBad(data.fields ?? []);
        throw new Error(data.error ?? "Something went wrong");
      }
      if (data.mode === "stripe") window.location.href = data.url;
      else router.push(data.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="grid grid-cols-2 gap-x-4 gap-y-5" noValidate>
      {FIELDS.map((fl) => (
        <label key={fl.name} className={cn("block", fl.span === 2 ? "col-span-2" : "col-span-2 sm:col-span-1")}>
          <span className="eyebrow !text-[10px]">{fl.label}</span>
          <input
            name={fl.name}
            type={"type" in fl ? fl.type : "text"}
            autoComplete={fl.auto}
            defaultValue={"value" in fl ? fl.value : undefined}
            required={!("optional" in fl)}
            className={cn(
              "mt-2 w-full border-b bg-transparent py-2 text-[15px] outline-none transition-colors focus:border-ink",
              bad.includes(fl.name) ? "border-warn" : "border-line",
            )}
          />
        </label>
      ))}
      <div className="col-span-2 mt-4">
        {error && <p className="mb-4 text-sm text-warn">{error}</p>}
        <button disabled={busy || disabled} className="btn btn-ink w-full" data-testid="pay">
          {busy ? "One moment…" : mode === "stripe" ? "Continue to secure payment" : "Continue to payment"}
        </button>
        <p className="mt-4 text-[12px] leading-relaxed text-stone">
          {mode === "stripe"
            ? "You will be taken to Stripe in test mode. Use the card 4242 4242 4242 4242 with any future date and CVC."
            : "Demo mode: no payment provider is configured, so the next step simulates payment without asking for a card."}
        </p>
      </div>
    </form>
  );
}
