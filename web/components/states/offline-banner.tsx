"use client";

import { CloudOff } from "lucide-react";
import { useTranslations } from "next-intl";
import { useSyncExternalStore } from "react";

function subscribe(change: () => void) {
  window.addEventListener("online", change);
  window.addEventListener("offline", change);
  return () => {
    window.removeEventListener("online", change);
    window.removeEventListener("offline", change);
  };
}

export const useOnline = () =>
  useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );

/** Shown only while this device has no network. */
export function OfflineBanner() {
  const t = useTranslations("states");
  const online = useOnline();
  return (
    <div role="status" className="flex-none">
      {!online && (
        <p className="bg-careful-wash text-careful-text flex items-center gap-2.5 px-4 py-2.5">
          <CloudOff aria-hidden="true" className="size-5 flex-none" />
          <span>
            <b>{t("offlineTitle")}</b> <span className="opacity-85">{t("offlineText")}</span>
          </span>
        </p>
      )}
    </div>
  );
}
