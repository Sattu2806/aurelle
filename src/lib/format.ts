const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

/** ₹48,500 / ₹2,85,000: Indian digit grouping, no paise. */
export function formatINR(rupees: number) {
  return inr.format(rupees);
}

export function formatCarat(ct: number | null | undefined) {
  if (!ct) return null;
  return `${ct.toFixed(2)} ct`;
}

export function cn(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(" ");
}
