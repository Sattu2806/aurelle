"use client";

import { useEffect, useRef } from "react";

import { cn } from "@/lib/format";
import { useShowroom, type Stage } from "@/store/showroom";

/** A transparent box in the page; the 3D stage frames itself into it and draws only inside it. */
export function StageSlot({ name, className, children }: { name: string; className?: string; children?: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const setSlot = useShowroom((s) => s.setSlot);
  useEffect(() => {
    setSlot(name, ref.current);
    return () => setSlot(name, null);
  }, [name, setSlot]);
  return (
    <div ref={ref} className={cn("pe-none relative", className)} data-stage-slot={name}>
      {children}
    </div>
  );
}

/** Pages declare what the stage should show; the stage animates from whatever it showed before. */
export function SetStage(stage: Stage) {
  const setStage = useShowroom((s) => s.setStage);
  const key = JSON.stringify(stage);
  useEffect(() => {
    setStage(JSON.parse(key));
  }, [key, setStage]);
  return null;
}
