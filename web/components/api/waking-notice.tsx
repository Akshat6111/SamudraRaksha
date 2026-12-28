"use client";

import { LoaderCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { useSyncExternalStore } from "react";

import { isWaking, subscribe } from "@/lib/api/waking";

/** A calm line shown while the free server starts. Put one on every screen that calls the API. */
export function WakingNotice() {
  const t = useTranslations("states");
  const waking = useSyncExternalStore(subscribe, isWaking, () => false);
  return (
    <div role="status">
      {waking && (
        <p className="bg-wash rounded-input flex items-center gap-3 px-4 py-3">
          <LoaderCircle aria-hidden="true" className="size-5 shrink-0 motion-safe:animate-spin" />
          <span>
            <span className="block font-semibold">{t("waking")}</span>
            <span className="text-grey text-small block">{t("wakingDetail")}</span>
          </span>
        </p>
      )}
    </div>
  );
}
