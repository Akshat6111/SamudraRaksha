"use client";

import { Pause, Play } from "lucide-react";
import { useTranslations } from "next-intl";

import { cn } from "@/lib/cn";

export type Shown = { p50: boolean; p90: boolean };

/** Play, scrub through the 72 hours, and switch the two areas on and off. */
export function Timeline({
  hour,
  now,
  playing,
  shown,
  onPlay,
  onScrub,
  onShown,
  className,
  last = 72,
  markNow = true,
}: {
  /** mark "now" on the track; off where there is no present, as on the landing page */
  markNow?: boolean;
  /** the run's length; a live run can be longer than 72 h */
  last?: number;
  hour: number;
  now: number;
  playing: boolean;
  shown: Shown;
  onPlay: () => void;
  onScrub: (hour: number) => void;
  onShown: (shown: Shown) => void;
  className?: string;
}) {
  const t = useTranslations("room");
  const h = Math.round(hour);
  const isNow = markNow && h === now;
  const levels = [
    ["p50", "50%", "bg-cloud-50"],
    ["p90", "90%", "border-[1.5px] border-dashed border-cloud-line"],
  ] as const;
  const Icon = playing ? Pause : Play;
  return (
    <div
      role="group"
      aria-label={t("playback")}
      className={cn(
        "shadow-float z-10 mx-auto flex max-w-[640px] items-center gap-2 rounded-xl bg-white py-2 pr-2.5 pl-2 xl:gap-3.5",
        className,
      )}
    >
      <button
        type="button"
        onClick={onPlay}
        aria-label={playing ? t("pause") : t("play")}
        className="bg-ink grid size-11 flex-none place-items-center rounded-full text-white"
      >
        <Icon aria-hidden="true" className="size-[18px] fill-current" />
      </button>
      <label className="min-w-0 flex-1">
        <span className="sr-only">{t("hours")}</span>
        <span className="relative block">
          <input
            type="range"
            min={0}
            max={last}
            step={1}
            value={h}
            onChange={(event) => onScrub(Number(event.target.value))}
            aria-valuetext={isNow ? t("now") : `+${h} h`}
            className="scrub"
            style={{ "--done": `${(hour / last) * 100}%` } as React.CSSProperties}
          />
          {/* where "now" is on the track */}
          <i
            aria-hidden="true"
            hidden={!markNow}
            className="bg-accent pointer-events-none absolute top-1/2 h-3 w-0.5 -translate-y-1/2 rounded-full"
            style={{ left: `calc(6px + (100% - 13px) * ${now / last})` }}
          />
        </span>
        <span aria-hidden="true" className="text-grey flex justify-between text-xs">
          {[0, 1, 2, 3].map((third) => (
            <i key={third} className="not-italic">
              {Math.round((last * third) / 3)}
              {third === 3 && " h"}
            </i>
          ))}
        </span>
      </label>
      <output className="min-w-14 text-center font-semibold max-xl:hidden">
        {isNow ? t("now") : `+${h} h`}
      </output>
      <div role="group" aria-label={t("areas")} className="flex max-xl:flex-col max-lg:flex-row">
        {levels.map(([key, label, look]) => (
          <button
            key={key}
            type="button"
            aria-pressed={shown[key]}
            onClick={() => onShown({ ...shown, [key]: !shown[key] })}
            className="hover:bg-wash aria-[pressed=false]:text-grey group flex min-h-6 items-center gap-1.5 rounded-lg px-1.5 text-xs font-semibold touch:min-h-11 touch:min-w-11"
          >
            <i
              className={cn(
                "h-2.5 w-3.5 rounded-[3px] group-aria-[pressed=false]:opacity-25",
                look,
              )}
            />
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
