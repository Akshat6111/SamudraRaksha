import type { ReactNode } from "react";

import { cn } from "@/lib/cn";

/** A small white label with a soft shadow: the map chip and the landing headline chips. */
export function Chip({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "border-line shadow-chip inline-flex items-center gap-2 rounded-xl border bg-white",
        "px-3.5 py-2 font-medium whitespace-nowrap",
        className,
      )}
    >
      {children}
    </span>
  );
}

/** The pulsing dot of a late boat; still for the other states. */
export function StatusDot({ tone }: { tone: "late" | "safe" | "idle" }) {
  return (
    <i
      aria-hidden="true"
      className={cn(
        "inline-block size-[9px] flex-none rounded-full",
        tone === "late" && "bg-late-dot animate-pulse-late",
        tone === "safe" && "bg-safe",
        tone === "idle" && "bg-idle",
      )}
    />
  );
}
