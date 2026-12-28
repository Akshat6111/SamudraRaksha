import { useTranslations } from "next-intl";

import { LanguageSwitch } from "@/components/i18n/language-switch";
import { TopBar } from "@/components/ui/top-bar";

import { SignOutButton } from "./sign-out-button";

type Screen = "phone" | "team" | "harbour" | "control" | "admin";

/** A role's page until its real screen is built: header, language switch, sign out. */
export function RolePlaceholder({
  screen,
  name,
  step,
}: {
  screen: Screen;
  name: string;
  step?: string;
}) {
  const t = useTranslations();
  return (
    <>
      <TopBar title={t(`screens.${screen}`)}>
        <span className="text-grey max-sm:sr-only">{name}</span>
        <SignOutButton />
      </TopBar>
      <main className="mx-auto grid max-w-md justify-items-start gap-4 p-6">
        <h2 className="text-title font-semibold">{t(`screens.${screen}`)}</h2>
        <p className="text-grey">{step ? t("common.coming", { step }) : t("common.comingLater")}</p>
        <LanguageSwitch />
      </main>
    </>
  );
}
