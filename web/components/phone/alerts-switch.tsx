"use client";

import { Bell } from "lucide-react";
import { useTranslations } from "next-intl";

import { cn } from "@/lib/cn";
import { usePush } from "@/lib/phone/use-push";

/** "Alerts on this phone". Only for signed-in people: the demo never asks for push. */
export function AlertsSwitch() {
  const t = useTranslations("phone");
  const { state, busy, failed, ready, toggle } = usePush();
  if (state === "checking") return null;
  const on = state === "on";
  const note = {
    on: t("alertsIsOn"),
    off: t("alertsOff"),
    blocked: t("alertsBlocked"),
    needsInstall: t("alertsInstall"),
    unsupported: t("alertsUnsupported"),
  }[state];
  const usable = ready && state !== "blocked";
  return (
    <div className="text-ink mt-3 self-stretch text-left">
      <button
        type="button"
        role="switch"
        aria-checked={on}
        disabled={!usable || busy}
        onClick={toggle}
        className="border-line flex min-h-16 w-full items-center gap-3 rounded-[20px] border bg-white px-4 py-2 text-left"
      >
        <Bell aria-hidden="true" className="size-7 flex-none" />
        <span className="flex-1">
          <span className="block text-lg font-semibold">{t("alerts")}</span>
          <span className="text-grey block text-app">{note}</span>
        </span>
        {usable && (
          <span
            aria-hidden="true"
            className={cn("flex h-7 w-12 flex-none rounded-full p-0.5", on ? "bg-safe" : "bg-rule")}
          >
            <i className={cn("size-6 rounded-full bg-white", on && "ml-auto")} />
          </span>
        )}
      </button>
      {failed && (
        <p
          role="alert"
          className="bg-late-wash text-accent-deep text-app mt-1.5 rounded-xl px-3 py-1"
        >
          {t("alertsFailed")}
        </p>
      )}
    </div>
  );
}
