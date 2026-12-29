"use client";

import { Search, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { memo, useCallback, useState } from "react";

import { type BoatStatus, StatusTag } from "@/components/ui/status-tag";
import { cn } from "@/lib/cn";

type Filter = BoatStatus | "all";

export type CaseListRow = {
  id: string;
  title: string;
  status: BoatStatus;
  /** the status word */
  label: string;
  /** harbour and time, under the title; the search looks here and at the title */
  line: string;
};

export function useStatusLabel() {
  const t = useTranslations();
  return useCallback(
    (status: BoatStatus) => (status === "overdue" ? t("room.overdue") : t(`status.${status}`)),
    [t],
  );
}

/** The left column: search, filters, the rows of one region and the day's counts. */
export const CaseList = memo(function CaseList({
  rows,
  selected,
  onSelect,
  onClose,
  empty,
  counts,
  note,
}: {
  rows: CaseListRow[];
  selected: string;
  onSelect: (id: string) => void;
  onClose: () => void;
  empty: string;
  counts: { overdue: number; sea: number; safe: number };
  note: string;
}) {
  const t = useTranslations("room");
  const status = useStatusLabel();
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const text = search.trim().toLowerCase();
  const shown = rows.filter(
    (row) =>
      (filter === "all" || row.status === filter) &&
      `${row.title} ${row.line}`.toLowerCase().includes(text),
  );
  const filters: [Filter, string][] = [
    ["all", t("all")],
    ["overdue", status("overdue")],
    ["sea", status("sea")],
    ["safe", status("safe")],
  ];
  return (
    <>
      <header className="hidden items-center justify-between pt-2.5 pr-3 pl-4 text-xl font-semibold max-lg:flex">
        <b>{t("cases")}</b>
        <button
          type="button"
          onClick={onClose}
          aria-label={t("closeList")}
          className="bg-wash grid size-11 place-items-center rounded-full"
        >
          <X aria-hidden="true" className="size-5" />
        </button>
      </header>
      <label className="border-line text-grey focus-within:border-ink focus-within:outline-ink mx-3 mt-3 mb-2 flex items-center gap-2 rounded-full border px-3 focus-within:outline-2 focus-within:-outline-offset-2">
        <Search aria-hidden="true" className="size-4" />
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={t("search")}
          aria-label={t("search")}
          className="text-ink h-9 min-w-0 flex-1 bg-transparent outline-none touch:h-11"
        />
      </label>
      <div
        role="group"
        aria-label={t("cases")}
        className="bg-wash mx-3 flex gap-0.5 rounded-full p-[3px]"
      >
        {filters.map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={filter === value}
            onClick={() => setFilter(value)}
            className="aria-pressed:bg-ink min-h-[30px] flex-auto rounded-full px-1 text-xs font-semibold whitespace-nowrap aria-pressed:text-white xl:text-small touch:min-h-11"
          >
            {label}
          </button>
        ))}
      </div>
      <ul className="min-h-0 flex-1 overflow-auto p-2">
        {shown.map((row) => (
          <li key={row.id}>
            <button
              type="button"
              aria-current={row.id === selected}
              onClick={() => onSelect(row.id)}
              className={cn(
                "hover:bg-wash grid w-full grid-cols-[1fr_auto] rounded-lg px-3 py-2.5 text-left",
                row.status === "overdue"
                  ? "aria-[current=true]:bg-late-wash"
                  : "aria-[current=true]:bg-row-on",
              )}
            >
              <b className="font-semibold">{row.title}</b>
              <StatusTag status={row.status} label={row.label} />
              <small className="text-grey col-span-2 text-small">{row.line}</small>
            </button>
          </li>
        ))}
        {shown.length === 0 && <li className="text-grey px-3 py-4">{empty}</li>}
      </ul>
      <p className="border-line border-t px-4 py-3 text-caption">
        <b className="block font-semibold">{t("summary", counts)}</b>
        <span className="text-grey">{note}</span>
      </p>
    </>
  );
});
