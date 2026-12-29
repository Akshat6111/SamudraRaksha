"use client";

import { Bell, TriangleAlert } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useId, useState, useSyncExternalStore } from "react";

import type { Notice } from "@/lib/control/data";
import { stamp } from "@/lib/i18n/stamp";

import { KINDS } from "./feed";

const SEEN_KEY = "room-notices-seen";

const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
/** When the list was last opened on this computer. */
function seenAt(): number {
  try {
    return Number(localStorage.getItem(SEEN_KEY) ?? 0);
  } catch {
    return 0; // storage is blocked: everything counts as new
  }
}

export function NoticeBell({
  notices,
  onPick,
}: {
  notices: Notice[];
  onPick: (caseId: string) => void;
}) {
  const t = useTranslations("control");
  const locale = useLocale();
  const id = useId();
  const [open, setOpen] = useState(false);
  const seen = useSyncExternalStore(subscribe, seenAt, () => 0);
  const unread = notices.filter((n) => Date.parse(n.at) > seen).length;

  function markSeen() {
    try {
      localStorage.setItem(SEEN_KEY, String(Date.now()));
    } catch {
      return;
    }
    listeners.forEach((listener) => listener());
  }

  return (
    <div className="relative">
      <button
        type="button"
        aria-label={unread ? t("bellNew", { count: unread }) : t("bell")}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          if (!open) markSeen();
          setOpen(!open);
        }}
        className="hover:bg-wash relative grid size-9 place-items-center rounded-full touch:size-11"
      >
        <Bell aria-hidden="true" className="size-5" />
        {unread > 0 && (
          <b
            aria-hidden="true"
            className="bg-accent absolute top-0.5 right-0 min-w-4 rounded-full px-1 text-center text-[11px] leading-4 text-white"
          >
            {unread}
          </b>
        )}
      </button>
      {open && (
        <div
          id={id}
          onKeyDown={(event) => event.key === "Escape" && setOpen(false)}
          className="border-line rounded-dialog shadow-float absolute top-11 right-0 z-40 max-h-[70vh] w-[300px] overflow-auto border bg-white p-2"
        >
          <h2 className="px-2 py-1 font-semibold">{t("bell")}</h2>
          {notices.length === 0 && <p className="text-grey px-2 py-2">{t("noNotices")}</p>}
          <ul>
            {notices.map((notice) => (
              <li key={notice.id}>
                <button
                  type="button"
                  disabled={!notice.caseId}
                  onClick={() => {
                    onPick(notice.caseId!);
                    setOpen(false);
                  }}
                  className="hover:bg-wash flex min-h-11 w-full gap-2 rounded-lg px-2 py-2 text-left"
                >
                  <TriangleAlert aria-hidden="true" className="text-accent mt-0.5 size-4" />
                  <span>
                    <b className="block font-semibold">
                      {notice.boat} · {t(KINDS[notice.kind] ?? "kindOverdue")}
                    </b>
                    <span className="text-grey text-small">{stamp(locale, notice.at)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
