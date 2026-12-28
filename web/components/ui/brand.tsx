import Link from "next/link";

import { cn } from "@/lib/cn";

/** The wave mark and name, linking home. */
export function Brand({ className, hideName = false }: { className?: string; hideName?: boolean }) {
  return (
    <Link
      href="/"
      className={cn(
        "inline-flex items-center gap-2 font-bold touch:min-h-11 touch:min-w-11",
        className,
      )}
    >
      <svg
        width="22"
        height="22"
        viewBox="0 0 28 28"
        aria-hidden="true"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
      >
        <circle cx="14" cy="14" r="12" />
        <path d="M5 16c3-3 6 3 9 0s6 3 9 0" />
      </svg>
      <span className={cn(hideName && "sr-only")}>SamudraRaksha</span>
    </Link>
  );
}
