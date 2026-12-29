import { type Interval, percent } from "@/lib/proof/data";

export type CoverageRow = {
  id: string;
  group: string;
  lead: string;
  share: Interval;
  text: string;
};

/** Share of buoys really inside an area, on a 0 to 100% line, against the share it promises. */
export function CoverageChart({
  title,
  target,
  rows,
}: {
  title: string;
  target: number;
  rows: CoverageRow[];
}) {
  const at = (value: number) => `${100 * value}%`;
  return (
    <figure>
      <figcaption className="mb-3 text-lead font-semibold">{title}</figcaption>
      <ul className="grid gap-1.5">
        {rows.map((row, i) => (
          <li key={row.id}>
            {row.group !== rows[i - 1]?.group && (
              <p className="text-soft mt-3 mb-1 font-medium">{row.group}</p>
            )}
            <div className="grid grid-cols-[3rem_1fr_2.75rem] items-center gap-3">
              <span className="text-grey text-caption">{row.lead}</span>
              <span aria-hidden="true" className="bg-bar-track relative h-1.5 rounded-full">
                <i className="bg-ink absolute -inset-y-1 w-px" style={{ left: at(target) }} />
                <i
                  className="bg-accent-a55 absolute inset-y-0 rounded-full"
                  style={{ left: at(row.share[1]), width: at(row.share[2] - row.share[1]) }}
                />
                <i
                  className="bg-accent absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white"
                  style={{ left: at(row.share[0]) }}
                />
              </span>
              <span className="text-right font-semibold" title={row.text}>
                {percent(row.share[0])}
                <span className="sr-only">: {row.text}</span>
              </span>
            </div>
          </li>
        ))}
      </ul>
    </figure>
  );
}
