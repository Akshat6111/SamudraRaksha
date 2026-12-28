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
}: {
  label: string;
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn("bg-wash flex gap-0.5 rounded-full p-[3px]", className)}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          lang={option.lang}
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className={cn(
            "aria-pressed:bg-ink flex-1 rounded-full px-3 py-1 text-small font-semibold whitespace-nowrap aria-pressed:text-white min-h-[30px] touch:min-h-11",
            option.className,
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
