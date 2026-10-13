"use client";

import { cn } from "@/lib/format";
import type { ViewOp } from "@/lib/concierge-protocol";
import { useShowroom } from "@/store/showroom";

const Btn = ({ label, onClick, active, children }: { label: string; onClick: () => void; active?: boolean; children: React.ReactNode }) => (
  <button
    onClick={onClick}
    aria-label={label}
    title={label}
    className={cn(
      "grid h-9 w-9 place-items-center rounded-full border text-taupe transition-colors",
      active ? "border-gold bg-gold-pale text-gold" : "border-line bg-ivory/70 hover:border-ink hover:text-ink",
    )}
  >
    {children}
  </button>
);

const icon = (d: string) => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden>
    <path d={d} />
  </svg>
);

export function ViewerControls({ slug }: { slug: string }) {
  const view = useShowroom((s) => s.view);
  const spinning = useShowroom((s) => s.spinning);
  const go = (op: ViewOp) => view(slug, op);
  return (
    <div className="pe-auto absolute bottom-5 left-4 flex items-center gap-2 sm:left-8">
      <Btn label="Turn left" onClick={() => go({ op: "rotate", direction: "left", degrees: 60 })}>
        {icon("M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-2")}
      </Btn>
      <Btn label="Turn right" onClick={() => go({ op: "rotate", direction: "right", degrees: 60 })}>
        {icon("m15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h2")}
      </Btn>
      <Btn label="Closer" onClick={() => go({ op: "zoom", direction: "in" })}>
        {icon("M11 4a7 7 0 1 1 0 14 7 7 0 0 1 0-14ZM21 21l-5-5M11 8v6M8 11h6")}
      </Btn>
      <Btn label="Further" onClick={() => go({ op: "zoom", direction: "out" })}>
        {icon("M11 4a7 7 0 1 1 0 14 7 7 0 0 1 0-14ZM21 21l-5-5M8 11h6")}
      </Btn>
      <Btn label={spinning ? "Stop turning" : "Turntable"} onClick={() => go({ op: spinning ? "stop" : "spin" })} active={spinning}>
        {icon("M21 12a9 9 0 1 1-3-6.7M21 4v5h-5")}
      </Btn>
      <Btn label="Full view" onClick={() => go({ op: "reset" })}>
        {icon("M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5")}
      </Btn>
      <span className="eyebrow ml-2 hidden !text-[9.5px] md:inline">Drag to turn · pinch to zoom</span>
    </div>
  );
}
