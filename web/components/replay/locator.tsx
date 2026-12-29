import type { LngLat } from "@/lib/map/geometry";
import { EAST_COAST } from "@/lib/replay/coast";
import { box, onInset, SIZE } from "@/lib/replay/locator";

const LAND = EAST_COAST.coast
  .map((ring) => `M${ring.map((p) => onInset(p).join(" ")).join("L")}Z`)
  .join("");

/** A tiny still map of India's east coast with a box where the buoy is. Not a second live map. */
export function Locator({ points, label }: { points: LngLat[]; label: string }) {
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${SIZE.width} ${SIZE.height}`}
      className="bg-sea-map shadow-float pointer-events-none absolute top-2 left-2 z-10 w-24 rounded-xl border-2 border-white lg:top-4 lg:left-4 lg:w-32"
    >
      <path d={LAND} className="fill-land" />
      <rect
        {...box(points)}
        fill="none"
        strokeWidth={1.5}
        vectorEffect="non-scaling-stroke"
        className="stroke-white"
      />
    </svg>
  );
}
