"use client";

import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";

import { Segmented } from "@/components/ui/segmented";
import { cn } from "@/lib/cn";
import { type Locale, LOCALE_COOKIE, LOCALE_NAMES, LOCALES } from "@/lib/i18n/locales";

const YEAR_S = 60 * 60 * 24 * 365;

function remember(locale: Locale) {
  document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=${YEAR_S}; samesite=lax`;
}

/** The four languages, with a warning beside any translation not yet checked by a speaker. */
export function LanguageSwitch({
  className,
  onColour = false,
}: {
  className?: string;
  onColour?: boolean;
}) {
  const router = useRouter();
  const locale = useLocale();
  const t = useTranslations();
  return (
    <div className={className}>
      <Segmented<Locale>
        label={t("common.language")}
        value={locale}
        onColour={onColour}
        onChange={(next) => {
          remember(next);
          router.refresh();
        }}
        // system fonts here, so a page does not download three scripts just for their names
        options={LOCALES.map((value) => ({
          value,
          label: LOCALE_NAMES[value],
          lang: value,
          className: "font-device",
        }))}
      />
      {locale !== "en" && (
        <p className={cn("mt-1.5 text-caption", !onColour && "text-grey")}>{t("common.draft")}</p>
      )}
    </div>
  );
}
