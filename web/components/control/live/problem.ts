"use client";

import { useTranslations } from "next-intl";
import { useCallback } from "react";

import type { ApiError } from "@/lib/api/errors";

/** A failed call to the drift API, in words. */
export function useProblemText() {
  const t = useTranslations("control");
  return useCallback(
    (error: ApiError) => {
      switch (error.problem) {
        case "waking":
          return t("problemWaking");
        case "offline":
          return t("problemOffline");
        case "signedOut":
          return t("problemSignedOut");
        case "notAllowed":
          return t("problemNotAllowed");
        case "busy":
          return t("problemBusy");
        case "refused":
          return t("problemRefused", { detail: error.detail });
        default:
          return t("problemFailed");
      }
    },
    [t],
  );
}
