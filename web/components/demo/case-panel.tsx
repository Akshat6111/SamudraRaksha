"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";
import { memo, type ReactNode, useCallback } from "react";

import { KindBadge } from "@/components/ui/badge";
import { StatusTag } from "@/components/ui/status-tag";
import { DEMO_NOW, type DemoCase } from "@/lib/demo/cases";
import { cn } from "@/lib/cn";
import { stamp } from "@/lib/i18n/stamp";

import { useStatusLabel } from "@/components/control/case-list";

/** "due 18:00", "in at 16:40" or "trip cancelled". */
export function useCaseLine() {
  const t = useTranslations("room");
  return useCallback(
    (c: DemoCase) => {
      if (c.due) return t("due", { time: c.due });
      if (c.backAt) return t("inAt", { time: c.backAt });
      return t("tripCancelled");
    },
    [t],
  );
}

export function Row({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="border-line border-b py-2">
      <dt className="text-grey text-caption">{term}</dt>
      <dd className="mt-px font-medium">{children}</dd>
    </div>
  );
}

/** The facts of one case, to read only. `collapsed` is the phone's closed bottom sheet. */
export const CasePanel = memo(function CasePanel({
  item,
  forecast,
  collapsed,
}: {
  item: DemoCase;
  forecast?: {
    kind: "ai" | "physics";
    area: number;
    at: string | null;
    fix: [number, number];
    fixTime: string;
  };
  collapsed: boolean;
}) {
  const t = useTranslations("room");
  const status = useStatusLabel();
  const line = useCaseLine();
  const locale = useLocale();
  const format = useFormatter();
  const late = item.overdueSince
    ? Math.floor((DEMO_NOW - Date.parse(item.overdueSince)) / 60_000)
    : null;
  const more = cn(collapsed && "max-lg:hidden");
  const crew = item.owner
    ? [t("owner", { name: item.owner }), ...(item.crew ?? [])]
    : [t("demoOwner"), t("moreCrew", { count: 3 })];
  return (
    <div
      className={cn(
        "px-5 py-4",
        collapsed &&
          "max-lg:grid max-lg:grid-cols-[auto_1fr] max-lg:content-start max-lg:gap-x-3 max-lg:py-0",
      )}
    >
      <header className="col-span-2 mb-3 flex items-center justify-between gap-2">
        <h2 className="text-[1.375rem] font-semibold tracking-tight">{item.id}</h2>
        <StatusTag status={item.status} label={status(item.status)} pill />
      </header>
      {forecast && late !== null ? (
        <>
          <p className="text-base font-medium">
            {t.rich("overdueFor", {
              hours: Math.floor(late / 60),
              minutes: late % 60,
              b: (chunks) => <b className="text-accent-deep font-bold">{chunks}</b>,
            })}
            <small className="text-grey block text-caption font-normal">
              {t("since", { time: stamp(locale, item.overdueSince!) })}
            </small>
          </p>
          <div className={cn("my-3.5 col-start-2", collapsed && "max-lg:my-0 max-lg:text-right")}>
            <small className="text-grey block text-caption">
              {forecast.at ? t("areaAt", { time: forecast.at }) : t("areaNow")}
            </small>
            <p>
              <b className="font-figure text-[2.875rem] leading-tight font-light tracking-tight max-lg:text-4xl">
                {format.number(forecast.area)}
              </b>{" "}
              km²
            </p>
            <div className={more}>
              <KindBadge label={t(forecast.kind)} />
              <small className="text-grey mt-1 block text-caption">
                {t(forecast.kind === "ai" ? "aiWhy" : "physicsWhy")} {t("accuracy")}
              </small>
            </div>
          </div>
        </>
      ) : null}
      <dl className={cn("col-span-2", forecast ? more : "")}>
        {forecast ? (
          <Row term={t("lastFix")}>
            {forecast.fixTime} · {forecast.fix[1].toFixed(3)}° N, {forecast.fix[0].toFixed(3)}° E
          </Row>
        ) : (
          <Row term={t("trip")}>{line(item)}</Row>
        )}
        <Row term={t("boat")}>
          {item.id} · {t("boatKind")}
        </Row>
        <Row term={t("harbour")}>{item.port}</Row>
        <Row term={t("crew")}>{crew.join(", ")}</Row>
        <Row term={t("ownerPhone")}>+91 00000 000{item.id.slice(-2)}</Row>
      </dl>
      <p className={cn("text-grey col-span-2 mt-4 text-caption", more)}>
        {t("readOnly")} {t("credits")}
      </p>
    </div>
  );
});
