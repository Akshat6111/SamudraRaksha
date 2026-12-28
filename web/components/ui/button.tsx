import Link from "next/link";
import type { ComponentProps } from "react";

import { cn } from "@/lib/cn";

const VARIANTS = {
  dark: "border-ink bg-ink text-white hover:bg-ink-hover",
  grey: "border-button-grey bg-button-grey hover:bg-button-grey-hover",
  outline: "border-line bg-white hover:border-ink",
  safe: "border-safe bg-safe text-white",
  /* on a full colour screen */
  light: "border-white bg-white text-ink",
};

const SIZES = {
  small: "min-h-9 px-[18px] text-app touch:min-h-11",
  medium: "min-h-10 px-[18px] touch:min-h-11",
  large: "min-h-11 px-6",
  tall: "min-h-[60px] w-full px-6 text-lead font-bold",
  /* a fisherman's actions: 64px, and 104px for "I'm back safe" */
  field: "min-h-16 w-full px-5 text-xl font-bold",
  huge: "min-h-[104px] w-full px-5 text-2xl font-bold",
};

type Look = { variant?: keyof typeof VARIANTS; size?: keyof typeof SIZES };

/** The classes of a pill button, for elements that must stay links. */
export function buttonClass({ variant = "outline", size = "medium" }: Look = {}): string {
  return cn(
    "inline-flex items-center justify-center gap-2 rounded-full border font-semibold",
    "transition-colors disabled:cursor-default disabled:opacity-40",
    VARIANTS[variant],
    SIZES[size],
  );
}

export function Button({
  variant,
  size,
  className,
  type = "button",
  ...props
}: ComponentProps<"button"> & Look) {
  return (
    <button type={type} className={cn(buttonClass({ variant, size }), className)} {...props} />
  );
}

export function ButtonLink({
  variant,
  size,
  className,
  ...props
}: ComponentProps<typeof Link> & Look) {
  return <Link className={cn(buttonClass({ variant, size }), className)} {...props} />;
}
