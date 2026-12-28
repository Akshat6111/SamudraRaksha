"use client";

import { CircleCheck, CircleX, Flag, Sailboat, Search, TriangleAlert } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";

import { LanguageSwitch } from "@/components/i18n/language-switch";
import { PhoneScreen, type Tone } from "@/components/phone/screen";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { stamp } from "@/lib/i18n/stamp";
import { useWhen } from "@/lib/phone/use-when";
import { familyState, isOpen, pastDue, sameIndianDay, timeline } from "@/lib/trips/logic";
import type { Boat, CaseInfo, Report, Trip } from "@/lib/trips/types";

import { CallButton } from "./call-button";
import { ReportDialog } from "./report-dialog";
import { Timeline } from "./timeline";

const LOOK = {
  none: { tone: "sand", icon: Sailboat, word: "noTrip" },
  sea: { tone: "sand", icon: Sailboat, word: "atSea" },
  late: { tone: "late", icon: TriangleAlert, word: "late" },
  safe: { tone: "safe", icon: CircleCheck, word: "backSafe" },
  cancelled: { tone: "sand", icon: CircleX, word: "tripCancelled" },
} as const;

export function FamilyScreen({
  boat,
  trip,
  search,
  now,
  account,
  picker,
  extra,
  demo,
  busy = false,
  problem = null,
  onReport,
}: {
  boat: Boat;
  trip: Trip | null;
  search: CaseInfo | null;
  now: number;
  account: ReactNode;
  /** for a family that follows more than one boat */
  picker?: ReactNode;
  extra?: ReactNode;
  demo: boolean;
  busy?: boolean;
  problem?: string | null;
  onReport: (report: Report) => void;
}) {
  const t = useTranslations("phone");
  const when = useWhen(now);
  const locale = useLocale();
  const [asking, setAsking] = useState(false);
  const state = familyState(trip);
  const { tone, icon: Icon, word } = LOOK[state];
  const colour = state === "late" || state === "safe";
  const open = isOpen(trip);
  // once a late boat has a case, asking again would open nothing: say so, calmly
  const searching = state === "late" && search !== null;
  const reportLabel = open && pastDue(trip, now) ? t("notBackYet") : t("reportProblem");
  // the big figure is a clock; another day's date goes in the line under it
  const moment = trip && Date.parse(state === "safe" ? trip.returnedAt! : trip.dueAt);
  const day = moment && !sameIndianDay(moment, now) ? stamp(locale, moment).split(",")[0] : null;

  return (
    <PhoneScreen tone={tone as Tone} centre account={account}>
      <LanguageSwitch className="mt-2 self-stretch" onColour={colour} />
      {picker}
      <span
        className={cn(
          "mt-6 mb-5 grid size-42 flex-none place-items-center rounded-full",
          colour ? "bg-white-a16" : "bg-white",
        )}
      >
        <Icon aria-hidden="true" strokeWidth={1.5} className="size-23" />
      </span>
      <p className="text-[1.375rem] font-semibold">{boat.name}</p>
      <p className="text-app">{boat.regNo}</p>
      {/* announced when the state changes, and still a heading */}
      <div aria-live="polite">
        <h1 className="text-[2.5rem] leading-tight font-bold">{t(word)}</h1>
      </div>
      {trip && state !== "cancelled" && (
        <>
          <p className="font-figure mt-6 text-[4.25rem] leading-none font-extralight">
            {stamp(locale, moment!, false)}
          </p>
          <p className="mt-2.5 text-[1.1875rem] leading-normal">
            {state === "sea" && t("dueBack")}
            {state === "late" && t("wasDue")}
            {state === "safe" && t("backAt", { harbour: boat.harbour.name })}
            {day && ` · ${day}`}
          </p>
        </>
      )}
      {open && search?.reportedAt && (
        <p
          role="status"
          className="text-ink mt-4 flex items-center gap-3 self-stretch rounded-[20px] bg-white px-4 py-3 text-left text-lg font-semibold"
        >
          <Flag aria-hidden="true" className="size-6 flex-none" />
          {t("problemReported")} · {when(search.reportedAt)}
        </p>
      )}
      <div className="mt-6 grid gap-3 self-stretch">
        {problem && (
          <p role="alert" className="text-body font-semibold">
            {problem}
          </p>
        )}
        {searching && (
          <div className="bg-white-a18 rounded-[20px] px-4 py-2">
            <p
              role="status"
              className="flex items-center justify-center gap-2.5 py-2 text-lg font-semibold"
            >
              <Search aria-hidden="true" className="size-6 flex-none" />
              {t("searchStarted", { time: when(search.openedAt) })}
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() => setAsking(true)}
              className="min-h-11 px-3 text-body font-semibold underline underline-offset-4"
            >
              {t("addInformation")}
            </button>
          </div>
        )}
        {open && !searching && (
          <Button
            variant={colour ? "light" : "outline"}
            size="field"
            disabled={busy}
            onClick={() => setAsking(true)}
          >
            <Flag aria-hidden="true" className="size-6" />
            {reportLabel}
          </Button>
        )}
        <CallButton demo={demo} variant={colour ? "light" : "dark"} />
      </div>
      {extra}
      {trip && <Timeline events={timeline(trip, search, now)} onColour={colour} />}
      {asking && (
        <ReportDialog
          title={searching ? t("addInformation") : reportLabel}
          adding={searching}
          onClose={(report) => {
            setAsking(false);
            if (report) onReport(report);
          }}
        />
      )}
    </PhoneScreen>
  );
}
