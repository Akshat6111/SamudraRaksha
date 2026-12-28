import { OctagonX, ShieldCheck, TriangleAlert, Waves, Wind } from "lucide-react";
import { useTranslations } from "next-intl";

import { cn } from "@/lib/cn";

export const SEA_LEVELS = ["safe", "careful", "danger"] as const;
export type SeaLevel = (typeof SEA_LEVELS)[number];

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

/** Real accounts until the forecast exists: no level, only the official sources. */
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
  const { icon: Icon, card, word } = LOOK[level];
  return (
    <div>
      <div className={cn("flex flex-col items-center rounded-[32px] px-4 pt-6 pb-4", card)}>
        <Icon aria-hidden="true" strokeWidth={1.5} className="size-19" />
        <p role="status" className="mt-2 mb-4 text-5xl leading-tight font-bold">
          {t(word)}
        </p>
        <div className="grid grid-cols-2 gap-2.5 self-stretch">
          {[
            { icon: Waves, value: waves, label: t("waves") },
            { icon: Wind, value: wind, label: t("wind") },
          ].map(({ icon: Mark, value, label }) => (
            <p
              key={label}
              className="bg-white-a18 flex flex-col items-center rounded-[20px] px-1 py-3 text-body"
            >
              <Mark aria-hidden="true" className="size-6" />
              <strong className="font-figure text-[1.75rem] leading-snug font-normal">
                {value}
              </strong>
              {label}
            </p>
          ))}
        </div>
      </div>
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
