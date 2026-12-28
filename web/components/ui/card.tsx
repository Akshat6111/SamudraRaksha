import type { ComponentProps } from "react";

import { cn } from "@/lib/cn";

/** A landing-page card: wash background, no border. Never put a card inside a card. */
export function Card({ className, ...props }: ComponentProps<"article">) {
  return <article className={cn("bg-wash rounded-card p-6", className)} {...props} />;
}

/** A white panel that floats over art or a plain page, such as the sign-in card. */
export function Sheet({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("shadow-sheet rounded-card overflow-hidden bg-white", className)}
      {...props}
    />
  );
}
