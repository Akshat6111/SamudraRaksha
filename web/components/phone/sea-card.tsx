import { OctagonX, ShieldCheck, Tornado, TriangleAlert, Waves, Wind } from "lucide-react";
import { useTranslations } from "next-intl";

import { cn } from "@/lib/cn";
import { useWhen } from "@/lib/phone/use-when";
import { assess, type SeaForecast, type SeaLevel } from "@/lib/sea/risk";

export const SEA_LEVELS: readonly SeaLevel[] = ["safe", "careful", "danger"];
export type { SeaLevel };

const LOOK = {
  safe: { icon: ShieldCheck, card: "bg-safe text-white", rule: "border-safe", word: "riskSafe" },
  careful: {
    icon: TriangleAlert,
    card: "bg-careful text-careful-ink",
    rule: "border-careful",
    word: "riskCareful",
  },
  danger: {
    icon: OctagonX,
    card: "bg-danger text-white",
    rule: "border-danger",
    word: "riskDanger",
  },
} as const;

/** Where the official warnings are, on every sea card. */
function Sources() {
  const t = useTranslations("phone");
  const link = "text-accent-deep inline-flex min-h-11 items-center px-2 font-bold underline";
  return (
    <p className="mt-3 text-center text-body">
      {t("notOfficial")} — {t("checkSources")}
      <span className="flex justify-center gap-4">
        <a className={link} href="https://incois.gov.in" target="_blank" rel="noopener noreferrer">
          INCOIS
        </a>
        <a
          className={link}
          href="https://mausam.imd.gov.in"
          target="_blank"
          rel="noopener noreferrer"
        >
          IMD
        </a>
      </span>
    </p>
  );
}

/** No trustworthy forecast: no level, only the official sources. */
export function SeaLinksCard() {
  const t = useTranslations("phone");
  return (
    <div>
      <div className="bg-wash flex flex-col items-center rounded-[32px] px-4 py-8 text-center">
        <Waves aria-hidden="true" strokeWidth={1.5} className="size-19" />
        <p className="mt-2 text-2xl font-bold">{t("checkSea")}</p>
      </div>
      <Sources />
    </div>
  );
}

type Figure = { icon: typeof Waves; value: string; unit?: string; label: string };

/** The level's word on its colour, with the figures behind it. */
function LevelPanel({
  level,
  period,
  figures,
  updated,
}: {
  level: SeaLevel;
  /** what the level is for, and that it is not official */
  period?: string[];
  figures: Figure[];
  updated?: string;
}) {
  const t = useTranslations("phone");
  const { icon: Icon, card, word } = LOOK[level];
  return (
    <div className={cn("flex flex-col items-center rounded-[32px] px-4 pt-6 pb-4", card)}>
      <Icon aria-hidden="true" strokeWidth={1.5} className="size-19" />
      <p role="status" className="mt-2 text-5xl leading-tight font-bold">
        {t(word)}
      </p>
      {period?.map((line) => (
        <p key={line} className="text-center text-body font-bold">
          {line}
        </p>
      ))}
      <div
        className={cn(
          "mt-4 grid gap-2 self-stretch",
          figures.length > 2 ? "grid-cols-3" : "grid-cols-2",
        )}
      >
        {figures.map(({ icon: Mark, value, unit, label }) => (
          <p
            key={label}
            className="bg-white-a18 flex flex-col items-center rounded-[20px] px-1 py-3 text-center text-body"
          >
            <Mark aria-hidden="true" className="size-6" />
            <strong className="font-figure text-[1.75rem] leading-snug font-normal">{value}</strong>
            {unit && <span>{unit}</span>}
            {label}
          </p>
        ))}
      </div>
      {updated && <p className="mt-3 text-body">{updated}</p>}
    </div>
  );
}

/**
 * A real account's card: the worst of the next 24 hours at the boat's harbour. Without a fresh,
 * complete forecast it is the links-only card.
 */
export function SeaForecastCard({ forecast, now }: { forecast?: SeaForecast; now: number }) {
  const t = useTranslations("phone");
  const when = useWhen(now);
  const outlook = assess(forecast, now);
  if (!outlook) return <SeaLinksCard />;
  return (
    <div>
      <LevelPanel
        level={outlook.level}
        period={[t("next24"), t("notOfficial")]}
        updated={t("updated", { time: when(outlook.madeAt) })}
        figures={[
          { icon: Waves, value: outlook.waveM.toFixed(1), unit: "m", label: t("waves") },
          { icon: Wind, value: String(outlook.windKmh), unit: "km/h", label: t("wind") },
          { icon: Tornado, value: String(outlook.gustKmh), unit: "km/h", label: t("gusts") },
        ]}
      />
      <Sources />
      <p className="mt-1 text-center text-body font-bold">{t("officialFirst")}</p>
      <p className="text-grey mt-2 text-center text-caption">
        {t.rich("forecastData", {
          source: (text) => (
            <a
              className="underline"
              href="https://open-meteo.com/"
              target="_blank"
              rel="noopener noreferrer"
            >
              {text}
            </a>
          ),
        })}
      </p>
    </div>
  );
}

/** The demo's card, on made-up values. The three levels below can be tapped to see each. */
export function SeaLevelCard({
  level,
  onLevel,
  waves,
  wind,
}: {
  level: SeaLevel;
  onLevel: (level: SeaLevel) => void;
  waves: string;
  wind: string;
}) {
  const t = useTranslations("phone");
  return (
    <div>
      <LevelPanel
        level={level}
        figures={[
          { icon: Waves, value: waves, label: t("waves") },
          { icon: Wind, value: wind, label: t("wind") },
        ]}
      />
      <div role="group" aria-label={t("seaLevel")} className="mt-3 grid grid-cols-3 gap-1.5">
        {SEA_LEVELS.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={value === level}
            onClick={() => onLevel(value)}
            className={cn(
              "text-grey aria-pressed:text-ink min-h-11 border-b-[5px] text-app font-bold",
              value === level ? LOOK[value].rule : "border-rule",
            )}
          >
            {t(LOOK[value].word)}
          </button>
        ))}
      </div>
      <Sources />
    </div>
  );
}
