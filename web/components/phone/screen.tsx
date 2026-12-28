import type { ReactNode } from "react";

import { cn } from "@/lib/cn";

const TONES = {
  plain: "bg-white text-ink",
  sand: "bg-sand-deep text-ink",
  late: "bg-late-screen text-white",
  safe: "bg-safe text-white",
};

export type Tone = keyof typeof TONES;

/**
 * One phone screen: the account controls on top, one main action at the bottom. With an action,
 * the screen is exactly as tall as the phone and only the content above the action scrolls, so
 * the button is always in view and never covers anything.
 */
export function PhoneScreen({
  tone = "plain",
  lead,
  account,
  children,
  actions,
  centre = false,
}: {
  tone?: Tone;
  /** left of the top row, such as a back button and title */
  lead?: ReactNode;
  /** the Demo badge and leave button, or sign out */
  account: ReactNode;
  children: ReactNode;
  actions?: ReactNode;
  centre?: boolean;
}) {
  const column = "mx-auto w-full max-w-md px-6";
  return (
    <main className={cn("flex flex-col", actions ? "h-dvh" : "min-h-dvh", TONES[tone])}>
      <div className={cn("min-h-0 flex-1", Boolean(actions) && "overflow-y-auto")}>
        <div
          className={cn(
            column,
            "flex min-h-full flex-col pt-[max(0.75rem,env(safe-area-inset-top))] pb-6",
          )}
        >
          <div className="flex min-h-11 items-center gap-3">
            {lead}
            <div className="text-ink ml-auto flex items-center gap-2">{account}</div>
          </div>
          <div className={cn("flex flex-1 flex-col", centre && "items-center text-center")}>
            {children}
          </div>
        </div>
      </div>
      {actions && (
        <div
          className={cn(
            column,
            "grid flex-none gap-2 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]",
          )}
        >
          {actions}
        </div>
      )}
    </main>
  );
}
