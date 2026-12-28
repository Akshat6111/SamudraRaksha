import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { LanguageSwitch } from "@/components/i18n/language-switch";
import { PhoneScreen } from "@/components/phone/screen";
import { Button } from "@/components/ui/button";

/** Before there is anything to show: loading, no connection, or no boat on this account. */
export function Waiting({
  account,
  state,
  onRetry,
}: {
  account: ReactNode;
  state: "loading" | "failed" | "noBoat";
  onRetry: () => void;
}) {
  const t = useTranslations("phone");
  const said = { loading: t("loading"), failed: t("loadFailed"), noBoat: t("noBoat") }[state];
  return (
    <PhoneScreen
      centre
      account={account}
      actions={
        state === "failed" && (
          <Button variant="dark" size="field" onClick={onRetry}>
            {t("retry")}
          </Button>
        )
      }
    >
      <LanguageSwitch className="mt-2 self-stretch" />
      <p role="status" className="mt-16 text-xl font-semibold">
        {said}
      </p>
    </PhoneScreen>
  );
}
