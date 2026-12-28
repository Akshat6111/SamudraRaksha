/** The mark every demo screen carries. */
export function DemoBadge({ label }: { label: string }) {
  return (
    <span className="border-late-edge text-accent-deep rounded-full border px-2.5 py-0.5 text-xs font-bold">
      {label}
    </span>
  );
}

/** "AI forecast" or "Physics forecast". */
export function KindBadge({ label }: { label: string }) {
  return (
    <span className="bg-late-wash text-accent-deep inline-block rounded-full px-2.5 py-0.5 text-xs font-bold">
      {label}
    </span>
  );
}
