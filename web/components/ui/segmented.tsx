"use client";

import { cn } from "@/lib/cn";

export type Option<T extends string> = {
  value: T;
  label: string;
  lang?: string;
  className?: string;
};

/** A pill row where one choice is on, such as Andhra / Odisha. */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  className,
  onColour = false,
}: {
  label: string;
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
  /** on a full colour screen, such as late or back safe */
  onColour?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        "flex gap-0.5 rounded-full p-[3px]",
        onColour ? "bg-white-a18" : "bg-wash",
        className,
      )}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          lang={option.lang}
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className={cn(
            "flex-1 rounded-full px-3 py-1 text-small font-semibold whitespace-nowrap min-h-[30px] touch:min-h-11",
            onColour
              ? "aria-pressed:text-ink aria-pressed:bg-white"
              : "aria-pressed:bg-ink aria-pressed:text-white",
            option.className,
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
