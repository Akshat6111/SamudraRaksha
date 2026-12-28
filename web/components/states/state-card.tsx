import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/cn";

const TONES = { plain: "", good: "text-safe", bad: "text-accent" };

/** Empty, finished or failed: an icon, a line in plain words and, if there is one, what to do. */
export function StateCard({
  icon: Icon,
  title,
  text,
  action,
  tone = "plain",
  className,
}: {
  icon: LucideIcon;
  title: string;
  text: string;
  action?: ReactNode;
  tone?: keyof typeof TONES;
  className?: string;
}) {
  return (
    <div
      role={tone === "bad" ? "alert" : "status"}
      className={cn("flex flex-col items-center gap-1.5 px-7 py-[30px] text-center", className)}
    >
      <Icon aria-hidden="true" strokeWidth={1.5} className={cn("size-11", TONES[tone])} />
      <h3 className="mt-1.5 text-[1.375rem] font-semibold tracking-tight">{title}</h3>
      <p className="text-grey max-w-80 leading-normal">{text}</p>
      {action && <div className="mt-3.5">{action}</div>}
    </div>
  );
}

/** A white card floating over a map. */
export const OVER_MAP =
  "shadow-sheet absolute top-1/2 left-1/2 z-10 w-[min(380px,calc(100%-24px))] -translate-x-1/2 -translate-y-1/2 rounded-[20px] bg-white";
