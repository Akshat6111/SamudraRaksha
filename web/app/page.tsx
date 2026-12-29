import { getTranslations } from "next-intl/server";

import { LanguageSwitch } from "@/components/i18n/language-switch";
import { AiSection } from "@/components/landing/ai-section";
import { Hero } from "@/components/landing/hero";
import { HowSection } from "@/components/landing/how-section";
import { TITLE, WRAP } from "@/components/landing/layout";
import { LandingMotion } from "@/components/landing/motion";
import { ProofSection } from "@/components/landing/proof-section";
import { SiteHeader } from "@/components/landing/site-header";
import { ButtonLink } from "@/components/ui/button";

const SOURCES = { incois: "https://incois.gov.in", imd: "https://mausam.imd.gov.in" };

export default async function LandingPage() {
  const t = await getTranslations();
  const link = (href: string) =>
    function Source(chunks: React.ReactNode) {
      return (
        <a href={href} className="underline" rel="noopener">
          {chunks}
        </a>
      );
    };
  return (
    <div data-landing>
      <SiteHeader />
      <main>
        <Hero />
        <AiSection />
        <HowSection />
        <ProofSection />
        <section aria-labelledby="h-closing" className={`${WRAP} pt-24 text-center lg:pt-40`}>
          <h2 id="h-closing" data-reveal className={`${TITLE} mb-6`}>
            {t("landing.closing")}
          </h2>
          <div data-reveal className="flex flex-wrap justify-center gap-3 max-lg:grid">
            <ButtonLink href="/demo" variant="dark" size="large">
              {t("common.tryDemo")}
            </ButtonLink>
            <ButtonLink href="/signin" variant="grey" size="large">
              {t("common.signIn")}
            </ButtonLink>
          </div>
        </section>
      </main>
      <footer
        id="data"
        className="border-line text-soft text-app mt-24 scroll-mt-20 border-t pt-14 pb-16 lg:mt-40"
      >
        <div data-reveal className={`${WRAP} grid gap-6 lg:grid-cols-[1fr_1.4fr] lg:gap-12`}>
          <strong className="text-ink block text-[1.375rem] leading-snug">
            {t.rich("landing.warning", {
              incois: link(SOURCES.incois),
              imd: link(SOURCES.imd),
            })}
          </strong>
          <div className="grid gap-3">
            <p>{t("landing.data")}</p>
            <p>{t("landing.demoNote")}</p>
            <LanguageSwitch className="max-w-sm" />
          </div>
        </div>
      </footer>
      <LandingMotion />
    </div>
  );
}
