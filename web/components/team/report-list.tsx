"use client";

import { useLocale, useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { stamp } from "@/lib/i18n/stamp";
import type { Report } from "@/lib/team/outbox";

/** Every report on this phone and how far it has got, newest first. */
export function ReportList({
  reports,
  sendingId,
  onRetry,
  onRadio,
  onClose,
}: {
  reports: Report[];
  sendingId: string | null;
  onRetry: (id: string) => void;
  onRadio: (id: string) => void;
  onClose: () => void;
}) {
  const t = useTranslations("team");
  const locale = useLocale();

  function name({ body }: Report) {
    switch (body.kind) {
      case "nothing":
        return t("reportNothing", { letter: body.letter });
      case "sighting":
        return t("reportSighting", { kind: t(body.seen) });
      case "photo":
        return t("reportPhoto");
      case "sweep":
        return t("reportSweep", { letter: body.letter });
    }
  }

  /** our codes in words; anything else is the drift service's own sentence */
  function why(reason = "") {
    if (reason === "notAllowed") return t("reasonNotAllowed");
    if (reason === "badData" || reason === "refused") return t("reasonBadData");
    return reason;
  }

  function state(report: Report) {
    if (report.id === sendingId) return t("stateSending");
    switch (report.state) {
      case "waiting":
        return report.reason === "signedOut" ? t("signedOut") : t("stateWaiting");
      case "sent":
        return t("stateSent");
      case "refused":
        return t("stateRefused", { reason: why(report.reason) });
      case "radio":
        return t("stateRadio");
    }
  }

  return (
    <div className="grid gap-3">
      <h2 className="text-lg font-semibold">{t("reportsTitle")}</h2>
      {reports.length === 0 && <p className="text-grey">{t("noReports")}</p>}
      <ul className="divide-line divide-y">
        {[...reports].reverse().map((report) => (
          <li key={report.id} className="grid gap-1 py-2.5">
            <span className="flex justify-between gap-3">
              <b className="font-semibold">{name(report)}</b>
              <span className="text-grey text-caption flex-none">
                {stamp(locale, report.body.at)}
              </span>
            </span>
            <span className={cn(report.state === "refused" && "text-accent-deep")}>
              {state(report)}
            </span>
            {report.state === "refused" && (
              <span className="flex flex-wrap gap-2">
                <Button size="large" onClick={() => onRetry(report.id)}>
                  {t("tryAgain")}
                </Button>
                <Button size="large" onClick={() => onRadio(report.id)}>
                  {t("toldRadio")}
                </Button>
              </span>
            )}
          </li>
        ))}
      </ul>
      <Button size="tall" onClick={onClose}>
        {t("close")}
      </Button>
    </div>
  );
}
