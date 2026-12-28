import { getTranslations } from "next-intl/server";

import { Brand } from "@/components/ui/brand";
import { ButtonLink } from "@/components/ui/button";

export default async function NotFound() {
  const t = await getTranslations();
  return (
    <div className="flex min-h-dvh flex-col text-center">
      <header className="px-6 py-5 text-left">
        <Brand />
      </header>
      <main className="flex flex-1 flex-col items-center justify-center p-6">
        <p className="font-figure text-[clamp(96px,18vw,200px)] leading-none font-extralight tracking-tighter">
          404
        </p>
        <h1 className="mt-2 mb-2.5 text-[clamp(26px,4vw,40px)] font-semibold tracking-tight">
          {t("states.notFoundTitle")}
        </h1>
        <p className="text-grey mb-6">{t("states.notFoundText")}</p>
        <div className="flex flex-wrap justify-center gap-2.5">
          <ButtonLink href="/" variant="dark" size="large">
            {t("states.goHome")}
          </ButtonLink>
          <ButtonLink href="/demo" variant="grey" size="large">
            {t("common.tryDemo")}
          </ButtonLink>
        </div>
      </main>
      <div
        aria-hidden="true"
        className="bg-sea-shallow rounded-card mx-4 mb-4 h-[26vh] bg-[url(/art/art.webp)] bg-cover bg-center"
      />
    </div>
  );
}
