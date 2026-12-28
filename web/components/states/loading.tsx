import { LoaderCircle } from "lucide-react";

import { cn } from "@/lib/cn";

/** A grey bar standing in for text that has not arrived. */
export function Bone({ className }: { className?: string }) {
  return <i className={cn("bg-tile my-2 block h-3 animate-pulse rounded-md", className)} />;
}

export function ListSkeleton({ rows = 7 }: { rows?: number }) {
  return (
    <div aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="px-3 py-2">
          <Bone className="w-[45%]" />
          <Bone className="h-2.5 w-[70%]" />
        </div>
      ))}
    </div>
  );
}

export function PanelSkeleton() {
  return (
    <div aria-hidden="true" className="px-5 py-4">
      <Bone className="h-6 w-1/2" />
      <Bone className="w-[55%]" />
      <Bone className="my-4 h-11 w-[70%]" />
      {Array.from({ length: 5 }, (_, i) => (
        <div key={i} className="border-line border-b py-1.5">
          <Bone className="w-[30%]" />
          <Bone className="w-[75%]" />
        </div>
      ))}
    </div>
  );
}

/** The pill over a map that is still drawing. */
export function MapLoading({ label }: { label: string }) {
  return (
    <p
      role="status"
      className="shadow-float absolute top-1/2 left-1/2 z-10 flex -translate-x-1/2 -translate-y-1/2 items-center gap-2.5 rounded-full bg-white px-5 py-3 font-semibold whitespace-nowrap"
    >
      <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
      {label}
    </p>
  );
}

/** A forecast is being computed: it takes 10 to 18 seconds on the free server. */
export function ForecastRunning({ title, text }: { title: string; text: string }) {
  return (
    <div role="status" className="px-7 py-[30px] text-center">
      <h3 className="text-[1.375rem] font-semibold tracking-tight">{title}</h3>
      <p className="text-grey mt-1.5">{text}</p>
      <i className="bg-tile mt-4 block h-1.5 overflow-hidden rounded-full">
        <i className="bg-accent animate-run block h-full w-2/5 rounded-full" />
      </i>
    </div>
  );
}
