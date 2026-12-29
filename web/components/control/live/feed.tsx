"use client";

import { Anchor, Radio, Sailboat, User, Users } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { caseLog } from "@/lib/control/log";
import type { CaseDetail, Vessel } from "@/lib/control/types";
import { stamp } from "@/lib/i18n/stamp";

type RoleKey = "roleFisher" | "roleFamily" | "roleOfficer" | "roleController" | "roleOther";
type KindKey = "kindOverdue" | "kindConcern" | "kindReturned" | "kindCancelled" | "kindNewFix";

const ROLES: Record<string, { icon: typeof User; key: RoleKey }> = {
  fisher: { icon: Sailboat, key: "roleFisher" },
  family: { icon: Users, key: "roleFamily" },
  harbour_officer: { icon: Anchor, key: "roleOfficer" },
  controller: { icon: Radio, key: "roleController" },
};

export const KINDS: Record<string, KindKey> = {
  overdue: "kindOverdue",
  concern: "kindConcern",
  returned: "kindReturned",
  cancelled: "kindCancelled",
  new_fix: "kindNewFix",
};

/** Who was told what about this case, and whether it reached their phone. */
export function AlertList({ detail }: { detail: CaseDetail }) {
  const t = useTranslations("control");
  const locale = useLocale();
  if (!detail.alerts.length) return <p className="text-grey px-5 py-4">{t("alertsNone")}</p>;
  return (
    <ol className="px-5 py-2">
      {detail.alerts.map((alert) => {
        const { icon: Icon, key } = ROLES[alert.role] ?? { icon: User, key: "roleOther" as const };
        return (
          <li key={alert.id} className="border-line flex gap-3 border-b py-2.5">
            <Icon aria-hidden="true" className="text-grey mt-0.5 size-4 flex-none" />
            <div className="min-w-0 flex-1">
              <b className="block font-semibold">
                {t(key)}
                {alert.name && <span className="text-grey font-normal"> · {alert.name}</span>}
              </b>
              <span className="text-grey text-small">
                {t(KINDS[alert.kind] ?? "kindOverdue")} · {t(alert.sent ? "pushSent" : "inApp")}
              </span>
            </div>
            <time className="text-grey text-small whitespace-nowrap">
              {stamp(locale, alert.at)}
            </time>
          </li>
        );
      })}
    </ol>
  );
}

export function CaseLog({ vessel, detail }: { vessel: Vessel; detail: CaseDetail }) {
  const t = useTranslations("control");
  const locale = useLocale();
  return (
    <ol className="px-5 py-2">
      {caseLog(vessel, detail).map((item) => (
        <li key={`${item.at}-${item.text}-${item.by}`} className="border-line border-b py-2.5">
          <time className="text-grey block text-caption">{stamp(locale, item.at)}</time>
          <b className="block font-medium">{t(item.text, item.values)}</b>
          <span className="text-grey text-small">{item.by || t("system")}</span>
        </li>
      ))}
    </ol>
  );
}
