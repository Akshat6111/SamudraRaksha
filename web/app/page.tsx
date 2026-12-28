import { useTranslations } from "next-intl";

import { LanguageSwitch } from "@/components/i18n/language-switch";
import { Brand } from "@/components/ui/brand";

export default function HomePage() {
  const t = useTranslations("common");
  return (
    <main className="mx-auto grid max-w-md justify-items-start gap-6 p-6">
      <Brand />
      <LanguageSwitch />
      <p>{t("tryDemo")}</p>
    </main>
  );
}
