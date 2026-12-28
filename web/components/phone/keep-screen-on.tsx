"use client";

import { Sun } from "lucide-react";
import { useTranslations } from "next-intl";

import { cn } from "@/lib/cn";
import { useWakeLock } from "@/lib/phone/use-wake-lock";

/** Off by default. With the screen on, the open page can go on sending the position. */
export function KeepScreenOn() {
  const t = useTranslations("phone");
  const { supported, on, failed, toggle } = useWakeLock();
  if (!supported) return <p className="text-grey mt-3 text-app">{t("wakeUnsupported")}</p>;
  return (
    <div className="mt-3">
      <button
        type="button"
        role="switch"
        aria-checked={on}
        onClick={toggle}
        className="border-line flex min-h-16 w-full items-center gap-3 rounded-[20px] border px-4 text-left"
      >
        <Sun aria-hidden="true" className="size-7 flex-none" />
        <span className="flex-1">
          <span className="block text-lg font-semibold">{t("keepScreenOn")}</span>
          <span className="text-grey block text-app">{t("batteryNote")}</span>
        </span>
        <span
          aria-hidden="true"
          className={cn("flex h-7 w-12 flex-none rounded-full p-0.5", on ? "bg-safe" : "bg-rule")}
        >
          <i className={cn("size-6 rounded-full bg-white", on && "ml-auto")} />
        </span>
      </button>
      {failed && (
        <p role="alert" className="text-accent-deep mt-1.5 text-app">
          {t("wakeFailed")}
        </p>
      )}
    </div>
  );
}
