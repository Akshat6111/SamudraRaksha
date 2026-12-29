"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Segmented } from "@/components/ui/segmented";
import { StatusTag } from "@/components/ui/status-tag";
import { cn } from "@/lib/cn";
import { BOARD_TABS, type BoardBoat, boardRows, type BoardTab } from "@/lib/harbour/board";
import { useWhen } from "@/lib/phone/use-when";

const REFRESH_MS = 60_000;

const TAB_LABEL = { left: "tabLeft", sea: "tabSea", back: "tabBack", late: "tabLate" } as const;
const TAG = { sea: "sea", back: "safe", late: "overdue" } as const;
const WORD = { sea: "tabSea", back: "backSafe", late: "tabLate" } as const;

/** Today's boats of one harbour, to look at only. A table, and cards on a phone. */
export function HarbourBoard({
  boats,
  now,
  demo,
}: {
  boats: BoardBoat[];
  /** the server's clock, so both sides render the same day */
  now: number;
  demo: boolean;
}) {
  const t = useTranslations("harbour");
  const when = useWhen(now);
  const router = useRouter();
  const [tab, setTab] = useState<BoardTab>("left");
  useEffect(() => {
    if (demo) return;
    const timer = setInterval(() => router.refresh(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [demo, router]);

  const rows = boardRows(boats, tab, now);
  const cell = "max-sm:flex max-sm:justify-between max-sm:gap-3 sm:px-3 sm:py-3";
  const label = "text-grey font-normal sm:hidden";

  return (
    <>
      <Segmented
        label={t("tabs")}
        className="mb-4 max-w-full overflow-x-auto sm:w-max"
        value={tab}
        onChange={setTab}
        options={BOARD_TABS.map((value) => ({
          value,
          label: `${t(TAB_LABEL[value])} ${boardRows(boats, value, now).length}`,
        }))}
      />
      {rows.length === 0 ? (
        <p className="text-grey py-6">{t("none")}</p>
      ) : (
        <table className="w-full text-left text-app max-sm:block">
          <thead className="text-grey text-small max-sm:sr-only">
            <tr className="border-line border-b">
              {(["boat", "crew", "left", "due", "status"] as const).map((key) => (
                <th key={key} scope="col" className="px-3 py-2 font-medium">
                  {t(key)}
                </th>
              ))}
              <th scope="col" className="px-3 py-2 font-medium">
                <span className="sr-only">{t("more")}</span>
              </th>
            </tr>
          </thead>
          <tbody className="max-sm:grid max-sm:gap-3">
            {rows.map((boat) => (
              <tr
                key={boat.id}
                className={cn(
                  "border-line max-sm:grid max-sm:gap-1.5 max-sm:rounded-card max-sm:border max-sm:p-4 sm:border-b",
                  boat.status === "late" && "bg-late-wash",
                )}
              >
                <th scope="row" className={cn(cell, "font-bold")}>
                  {boat.reg}
                </th>
                <td className={cell}>
                  <span className={label}>{t("crew")}</span>
                  <span className="max-sm:text-right">
                    {typeof boat.crew === "number" ? t("people", { count: boat.crew }) : boat.crew}
                  </span>
                </td>
                <td className={cell}>
                  <span className={label}>{t("left")}</span>
                  {when(boat.departAt)}
                </td>
                <td className={cell}>
                  <span className={label}>{t("due")}</span>
                  {when(boat.dueAt)}
                </td>
                <td className={cell}>
                  <span className={label}>{t("status")}</span>
                  <StatusTag status={TAG[boat.status]} label={t(WORD[boat.status])} />
                </td>
                <td className={cn("sm:px-3", boat.status !== "late" && "max-sm:hidden")}>
                  {boat.status !== "late" ? null : demo ? (
                    <Link
                      href="/demo"
                      className="inline-flex min-h-11 items-center gap-1 font-semibold underline"
                    >
                      {t("openDemo")}
                      <ChevronRight aria-hidden="true" className="size-4" />
                    </Link>
                  ) : (
                    <span className="text-grey text-small">
                      {boat.lastFix
                        ? t("lastFix", {
                            time: when(boat.lastFix.at),
                            place: `${boat.lastFix.lat.toFixed(3)}° N, ${boat.lastFix.lon.toFixed(3)}° E`,
                          })
                        : t("noFix")}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
