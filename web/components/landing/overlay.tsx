import { type Box, curve, line, placeLabel, type Point, type Size } from "@/lib/landing/shapes";
import { CLOUD } from "@/lib/map/colours";
import { cn } from "@/lib/cn";

export const HALO = "fill-white stroke-sea-halo stroke-[3px] [paint-order:stroke]";

/** The 50% area with a warm fill and the 90% area as a dashed outline, as on the live map. */
export function Cloud({ id, inner, outer }: { id: string; inner: Point[][]; outer: Point[][] }) {
  const all = inner.flat();
  if (all.length === 0) return null;
  const cx = all.reduce((sum, p) => sum + p[0], 0) / all.length;
  const cy = all.reduce((sum, p) => sum + p[1], 0) / all.length;
  const r = Math.max(...all.map((p) => Math.hypot(p[0] - cx, p[1] - cy)));
  return (
    <>
      <defs>
        <radialGradient id={id} gradientUnits="userSpaceOnUse" cx={cx} cy={cy} r={r}>
          {CLOUD.fill.map(([offset, colour]) => (
            <stop key={offset} offset={offset} stopColor={colour} />
          ))}
        </radialGradient>
      </defs>
      <path fill={`url(#${id})`} fillRule="evenodd" d={inner.map(curve).join("")} />
      {outer.map((loop, i) => (
        <path
          key={i}
          className="stroke-cloud-90 fill-none stroke-[1.8px] [stroke-dasharray:5_4]"
          d={curve(loop)}
        />
      ))}
    </>
  );
}

/** A name in a white pill, centred on a point. */
export function Pill({ at, text, lit = false }: { at: Point; text: string; lit?: boolean }) {
  const width = text.length * 6.8 + 16;
  return (
    <g>
      <rect
        className={lit ? "fill-ink" : "fill-white"}
        x={at[0] - width / 2}
        y={at[1] - 10}
        width={width}
        height={20}
        rx={10}
      />
      <text
        className={cn("font-semibold", lit ? "fill-white" : "fill-ink")}
        textAnchor="middle"
        x={at[0]}
        y={at[1] + 4}
      >
        {text}
      </text>
    </g>
  );
}

/** A label near a point, moved until it covers nothing else; left out if it cannot be. */
export function callout(size: Size, at: Point, text: string, taken: Box[], town = false) {
  const spot = placeLabel(size, at, text.length * 7.6, taken);
  if (!spot) return null;
  return (
    <g key={text}>
      {spot.leader && <path className="fill-none stroke-white opacity-70" d={line(spot.leader)} />}
      {town && <circle className="fill-ink stroke-white" cx={at[0]} cy={at[1]} r={3} />}
      <text
        className={town ? "fill-ink stroke-land stroke-[3px] [paint-order:stroke]" : HALO}
        textAnchor="middle"
        x={spot.x}
        y={spot.y + 4.5}
      >
        {text}
      </text>
    </g>
  );
}

/** A bar showing a distance, in the bottom left corner. */
export function Scale({ size, width, text }: { size: Size; width: number; text: string }) {
  return (
    <g>
      <path className="stroke-white stroke-2" d={`M16 ${size.height - 18}h${width}`} />
      <text className={HALO} x={16} y={size.height - 26}>
        {text}
      </text>
    </g>
  );
}
