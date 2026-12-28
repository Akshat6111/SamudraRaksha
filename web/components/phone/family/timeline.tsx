import { CircleCheck, Flag, type LucideIcon, MapPin, Sailboat, Search, Timer } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { cn } from "@/lib/cn";
import { stamp } from "@/lib/i18n/stamp";
import type { Event } from "@/lib/trips/logic";

const LOOK: Record<Event["kind"], { icon: LucideIcon; word: `event${string}` }> = {
  left: { icon: Sailboat, word: "eventLeft" },
  position: { icon: MapPin, word: "eventPosition" },
  due: { icon: Timer, word: "eventDue" },
  reported: { icon: Flag, word: "eventReported" },
  caseOpened: { icon: Search, word: "eventCase" },
  back: { icon: CircleCheck, word: "eventBack" },
};

/** What has happened on this trip, oldest first. Every row has its date as well as its time. */
export function Timeline({ events, onColour }: { events: Event[]; onColour: boolean }) {
  const t = useTranslations("phone");
  const locale = useLocale();
  return (
    <section aria-label={t("timelineTitle")} className="mt-8 self-stretch text-left">
      <h2 className="text-lg font-semibold">{t("timelineTitle")}</h2>
      <ol>
        {events.map(({ kind, at }) => {
          const { icon: Icon, word } = LOOK[kind];
          return (
            <li
              key={kind}
              className={cn(
                "flex items-center gap-3 border-b py-3 text-body",
                onColour ? "border-white-a18" : "border-rule",
              )}
            >
              <Icon aria-hidden="true" className="size-5 flex-none" />
              <span className="flex-1">{t(word as "eventLeft")}</span>
              <time dateTime={at} className="font-semibold whitespace-nowrap">
                {stamp(locale, at)}
              </time>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
