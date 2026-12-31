import { useLocale } from "next-intl";
import { useCallback } from "react";

import { odiaDate } from "@/lib/i18n/stamp";

/** When a replay began, in India's time, with the year: these are years-old tracks. */
export function useReplayTime() {
  const locale = useLocale();
  return useCallback(
    (iso: string) =>
      locale === "or"
        ? odiaDate(iso, { withYear: true })
        : new Intl.DateTimeFormat(locale, {
            dateStyle: "medium",
            timeStyle: "short",
            timeZone: "Asia/Kolkata",
          }).format(Date.parse(iso)),
    [locale],
  );
}
