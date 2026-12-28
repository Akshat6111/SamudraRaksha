"use client";

import { Search, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { memo, useState } from "react";

import { StatusTag, type BoatStatus } from "@/components/ui/status-tag";
import { countOf, type DemoCase, listCases } from "@/lib/demo/cases";
import { cn } from "@/lib/cn";

type Filter = BoatStatus | "all";

/** "due 18:00", "in at 16:40" or "trip cancelled". */
export function useCaseLine() {
  const t = useTranslations("room");
  return (c: DemoCase) => {
    if (c.due) return t("due", { time: c.due });
    if (c.backAt) return t("inAt", { time: c.backAt });
    return t("tripCancelled");
  };
}

export function useStatusLabel() {
  const t = useTranslations();
  return (status: BoatStatus) => (status === "overdue" ? t("room.overdue") : t(`status.${status}`));
}

export const CaseList = memo(function CaseList({
  region,
  selected,
  onSelect,
  onClose,
  updated,
}: {
  region: DemoCase["region"];
  selected: string;
  onSelect: (id: string) => void;
  onClose: () => void;
  updated: string;
}) {
  const t = useTranslations("room");
  const status = useStatusLabel();
  const line = useCaseLine();
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const rows = listCases(region, filter, search);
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
        {rows.map((c) => (
          <li key={c.id}>
            <button
              type="button"
              aria-current={c.id === selected}
              onClick={() => onSelect(c.id)}
              className={cn(
                "hover:bg-wash grid w-full grid-cols-[1fr_auto] rounded-lg px-3 py-2.5 text-left",
                c.status === "overdue"
                  ? "aria-[current=true]:bg-late-wash"
                  : "aria-[current=true]:bg-row-on",
              )}
            >
              <b className="font-semibold">{c.id}</b>
              <StatusTag status={c.status} label={status(c.status)} />
              <small className="text-grey col-span-2 text-small">
                {c.port} · {line(c)}
              </small>
            </button>
          </li>
        ))}
        {rows.length === 0 && (
          <li className="text-grey px-3 py-4">{t("none", { region: t(region) })}</li>
        )}
      </ul>
      <p className="border-line border-t px-4 py-3 text-caption">
        <b className="block font-semibold">
          {t("summary", {
            overdue: countOf("overdue"),
            sea: countOf("sea"),
            safe: countOf("safe"),
          })}
        </b>
        <span className="text-grey">{t("updated", { time: updated })}</span>
      </p>
    </>
  );
});
