"use client";

import { Anchor, Radio, Sailboat, Users } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import type { DemoCase } from "@/lib/demo/cases";
import type { DemoPlan, ForecastData } from "@/lib/demo/data";
import { stamp } from "@/lib/i18n/stamp";

const percent = (share: number) => Math.round(100 * share);

/** The recorded search plan. `searched` shows it as it was replanned after team A's report. */
export function DemoPlanTab({
  forecast,
  searched,
  onSearched,
}: {
  forecast?: ForecastData;
  searched: boolean;
  onSearched: (next: boolean) => void;
}) {
  const t = useTranslations("control");
  const room = useTranslations("room");
  const locale = useLocale();
  if (!forecast) return <p className="text-grey px-5 py-4">{t("noCase")}</p>;
  const plan: DemoPlan = searched && forecast.after ? forecast.after.plan : forecast.plan;
  const at = Date.parse(forecast.startUtc) + forecast.planHour * 3_600_000;
  return (
    <div className="grid gap-3 px-5 py-3">
      <p className="text-grey">{t("zonesFor", { time: stamp(locale, at) })}</p>
      <ul className="divide-line divide-y">
        {plan.teams.map((team) => (
          <li
            key={team.letter}
            className="grid grid-cols-[auto_1fr_auto] items-center gap-x-2.5 py-2"
          >
            <i className="bg-ink row-span-2 grid size-7 place-items-center rounded-full text-small font-bold text-white not-italic">
              {team.letter}
            </i>
            <b className="font-semibold">{team.name}</b>
            <strong className="font-figure text-xl font-light">{percent(team.success)}%</strong>
            <span className="text-grey col-span-2 text-caption">
              {t("zoneCover", { pod: percent(team.pod) })}
              {searched && team.letter === "A" && ` · ${t("searched")}`}
            </span>
          </li>
        ))}
      </ul>
      <p className="font-medium">{t("totalChance", { percent: percent(plan.success) })}</p>
      {searched && (
        <p className="text-grey text-small">
          {room("wasChance", { percent: percent(forecast.plan.success) })}
        </p>
      )}
      {forecast.after ? (
        <Button variant="dark" onClick={() => onSearched(!searched)}>
          {room(searched ? "undoReport" : "nothingInA")}
        </Button>
      ) : (
        <p className="text-grey text-caption">{room("replanOnly")}</p>
      )}
      <p className="text-grey text-caption">{t("estimate")}</p>
    </div>
  );
}

const PEOPLE = [
  { icon: Sailboat, role: "roleFisher", sent: "pushSent" },
  { icon: Users, role: "roleFamily", sent: "pushSent" },
  { icon: Anchor, role: "roleOfficer", sent: "inApp" },
  { icon: Radio, role: "roleController", sent: "inApp" },
] as const;

export function DemoAlerts({ item }: { item: DemoCase }) {
  const t = useTranslations("control");
  const room = useTranslations("room");
  const locale = useLocale();
  if (!item.overdueSince) return <p className="text-grey px-5 py-4">{room("noAlertsNotLate")}</p>;
  const at = stamp(locale, item.overdueSince);
  return (
    <div className="px-5 py-2">
      <ol>
        {PEOPLE.map(({ icon: Icon, role, sent }) => (
          <li key={role} className="border-line flex gap-3 border-b py-2.5">
            <Icon aria-hidden="true" className="text-grey mt-0.5 size-4 flex-none" />
            <div className="min-w-0 flex-1">
              <b className="block font-semibold">{t(role)}</b>
              <span className="text-grey text-small">
                {t("kindOverdue")} · {t(sent)}
              </span>
            </div>
            <time className="text-grey text-small whitespace-nowrap">{at}</time>
          </li>
        ))}
      </ol>
      <p className="text-grey mt-2 text-caption">{room("demoData")}</p>
    </div>
  );
}

export function DemoLog({
  item,
  forecast,
  searched,
}: {
  item: DemoCase;
  forecast?: ForecastData;
  searched: boolean;
}) {
  const t = useTranslations("control");
  const room = useTranslations("room");
  const locale = useLocale();
  const since = item.overdueSince ? stamp(locale, item.overdueSince) : null;
  const lines =
    since && forecast
      ? [
          ...(searched ? [{ id: "searched", at: "", text: t("logSearched") }] : []),
          {
            id: "plan",
            at: since,
            text: t("logPlan", { count: forecast.plan.teams.length }),
          },
          { id: "drift", at: since, text: t("logDrift") },
          { id: "opened", at: since, text: t("logOpened") },
        ]
      : [{ id: "departed", at: "", text: t("logDeparted") }];
  return (
    <div className="px-5 py-2">
      <ol>
        {lines.map((line) => (
          <li key={line.id} className="border-line border-b py-2.5">
            {line.at && <time className="text-grey block text-caption">{line.at}</time>}
            <b className="block font-medium">{line.text}</b>
          </li>
        ))}
      </ol>
      <p className="text-grey mt-2 text-caption">{room("demoData")}</p>
    </div>
  );
}
