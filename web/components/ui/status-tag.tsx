import { Check, TriangleAlert, X } from "lucide-react";

import { cn } from "@/lib/cn";

export type BoatStatus = "overdue" | "sea" | "safe" | "cancelled";

const LOOK = {
  overdue: { icon: TriangleAlert, text: "text-accent-deep", pill: "bg-late-wash" },
  sea: { icon: null, text: "text-grey", pill: "bg-wash" },
  safe: { icon: Check, text: "text-safe", pill: "bg-wash" },
  cancelled: { icon: X, text: "text-grey", pill: "bg-wash" },
};

/** A status is always shape, colour and words together, so the word is required. */
export function StatusTag({
  status,
  label,
  pill = false,
}: {
  status: BoatStatus;
  label: string;
  pill?: boolean;
}) {
  const { icon: Icon, text, pill: background } = LOOK[status];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-small font-medium whitespace-nowrap",
        text,
        pill && cn("rounded-full px-[11px] py-1", background),
      )}
    >
      {Icon && <Icon aria-hidden="true" className="size-3.5" />}
      {label}
    </span>
  );
}
