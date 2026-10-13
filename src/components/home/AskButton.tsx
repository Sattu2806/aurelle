"use client";

import { conciergeBus } from "../concierge/Concierge";

export function AskButton({ className, children, question }: { className?: string; children: React.ReactNode; question?: string }) {
  return (
    <button className={className} onClick={() => (question ? conciergeBus.ask(question) : conciergeBus.focus())}>
      {children}
    </button>
  );
}
