import { Clock } from "lucide-react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";

import { LanguageSwitch } from "@/components/i18n/language-switch";
import { Brand } from "@/components/ui/brand";
import { ButtonLink } from "@/components/ui/button";
import { Chip, StatusDot } from "@/components/ui/chip";
import { stamp } from "@/lib/i18n/stamp";

const SOURCES = { incois: "https://incois.gov.in", imd: "https://mausam.imd.gov.in" };

/** The top of the landing page; the story below it arrives in Step 3.9. */
export default async function LandingPage() {
  const t = await getTranslations();
  const time = stamp(await getLocale(), new Date(), false);
  const link = (href: string) =>
    function Source(chunks: React.ReactNode) {
      return (
        <a href={href} className="underline" rel="noopener">
          {chunks}
        </a>
      );
    };
  const chip =
    "animate-float mx-[0.15em] h-[2.75em] rounded-[0.75em] px-[0.9em] align-[0.22em] text-[max(14px,0.32em)] leading-none tracking-normal";
  return (
    <>
      <header className="mx-auto flex h-16 w-[calc(100%-32px)] max-w-[1280px] items-center justify-between gap-3 lg:w-[calc(100%-64px)]">
        <Brand className="text-lead" />
        <ButtonLink href="/signin" variant="dark" size="small">
          {t("common.signIn")}
        </ButtonLink>
      </header>
      <main className="mx-auto w-[calc(100%-32px)] max-w-[1280px] pt-7 text-center lg:w-[calc(100%-64px)] lg:pt-3">
        <h1 className="text-[2.3125rem] leading-[1.3] font-semibold tracking-[-0.035em] lg:text-[clamp(34px,4.1vw,58px)] lg:leading-[1.16]">
          <span className="block">
            {t("landing.find")}{" "}
            <Chip className={chip}>
              <StatusDot tone="late" />
              <span>
                <b className="max-lg:hidden">DEMO-007 · </b>
                {t("room.overdue")}
              </span>
            </Chip>{" "}
            {t("landing.boat")}
          </span>
          <span className="block">
            {t("landing.whileThere")}{" "}
            <Chip className={chip}>
              <Clock aria-hidden="true" className="size-[1.5em]" />
              <time className="font-bold">{time}</time>
            </Chip>{" "}
            {t("landing.stillTime")}
          </span>
        </h1>
        <p className="text-grey mx-auto mt-5 max-w-[640px] text-base text-balance lg:mt-3">
          {t("landing.lead")}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3 max-lg:grid lg:mt-4">
          <ButtonLink href="/demo" variant="dark" size="large">
            {t("common.tryDemo")}
          </ButtonLink>
          <ButtonLink href="/signin" variant="grey" size="large">
            {t("common.signIn")}
          </ButtonLink>
        </div>
        <p className="mt-3">
          <Link href="/replay" className="inline-block py-2.5 font-semibold underline">
            {t("replay.link")}
          </Link>
        </p>
        <figure className="bg-sea-art rounded-art relative mt-9 h-[max(220px,100svh-420px)] overflow-hidden lg:mt-6">
          {/* a real image, so the browser finds it early; phones get the smaller file */}
          <picture>
            <source media="(max-width: 899px)" srcSet="/art/art-small.webp" />
            <img
              src="/art/art.webp"
              alt=""
              fetchPriority="high"
              className="absolute inset-0 size-full object-cover"
            />
          </picture>
          <figcaption className="absolute inset-x-5 bottom-5 text-right text-xs text-white [text-shadow:0_1px_3px_var(--color-credit-shadow-a80)] max-lg:text-center">
            {t("landing.artCredit")}
          </figcaption>
        </figure>
      </main>
      <footer className="border-line text-soft text-app mt-24 border-t pt-14 pb-16">
        <div className="mx-auto grid w-[calc(100%-32px)] max-w-[1280px] gap-6 lg:w-[calc(100%-64px)] lg:grid-cols-[1fr_1.4fr] lg:gap-12">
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
    </>
  );
}
