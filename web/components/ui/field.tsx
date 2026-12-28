import { type ComponentProps, useId } from "react";

import { cn } from "@/lib/cn";

/** A labelled input, with an optional fixed prefix such as +91. */
export function Field({
  label,
  prefix,
  invalid = false,
  className,
  ...props
}: ComponentProps<"input"> & { label: string; prefix?: string; invalid?: boolean }) {
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="font-semibold">
        {label}
      </label>
      <div
        className={cn(
          "border-line rounded-input flex h-[50px] items-center border",
          // one ring around the whole field, drawn over its border so it never looks double
          "focus-within:outline-ink focus-within:outline-2 focus-within:-outline-offset-2",
          invalid && "border-accent focus-within:outline-accent border-2",
        )}
      >
        {prefix && <span className="text-grey pl-3.5 text-base">{prefix}</span>}
        <input
          id={id}
          aria-invalid={invalid || undefined}
          className={cn(
            "rounded-input h-full w-full min-w-0 bg-transparent px-3.5 text-base outline-none",
            className,
          )}
          {...props}
        />
      </div>
    </div>
  );
}
