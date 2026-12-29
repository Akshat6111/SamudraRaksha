import { cn } from "@/lib/cn";

export type Bar = {
  id: string;
  label: string;
  value: number;
  text: string;
  /** the low and high ends of the 95% interval */
  range?: [number, number];
  ours?: boolean;
};

/** Labelled horizontal bars. Ours is told apart by weight and colour, and every bar by its name. */
export function BarList({ bars, max }: { bars: Bar[]; max: number }) {
  const at = (value: number) => `${(100 * value) / max}%`;
  return (
    <dl className="grid gap-3">
      {bars.map((bar) => (
        <div
          key={bar.id}
          className={cn(
            "flex flex-wrap items-baseline justify-between gap-x-3",
            bar.ours && "font-bold",
          )}
        >
          <dt className={cn(!bar.ours && "text-soft")}>{bar.label}</dt>
          <dd className="text-right">{bar.text}</dd>
          <dd aria-hidden="true" className="bg-bar-track relative mt-1.5 h-2 w-full rounded-r">
            <i
              className={cn(
                "absolute inset-y-0 left-0 rounded-r",
                bar.ours ? "bg-accent" : "bg-bar",
              )}
              style={{ width: at(bar.value) }}
            />
            {bar.range && (
              <i
                className="bg-ink absolute top-1/2 h-px -translate-y-1/2"
                style={{ left: at(bar.range[0]), width: at(bar.range[1] - bar.range[0]) }}
              />
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}
