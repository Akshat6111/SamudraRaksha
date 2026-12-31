import { Clock } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";

import { ButtonLink } from "@/components/ui/button";
import { Chip, StatusDot } from "@/components/ui/chip";
import { stamp } from "@/lib/i18n/stamp";
import { LATE_BOAT } from "@/lib/landing/demo";

import { HeroWindow } from "./hero-window";
import { WRAP } from "./layout";
import { LiveClock } from "./live-clock";

const CHIP =
  "animate-float mx-[0.15em] h-[2.75em] rounded-[0.75em] px-[0.9em] align-[0.22em] text-[max(14px,0.32em)] leading-none tracking-normal";

export async function Hero() {
  const t = await getTranslations();
  const time = stamp(await getLocale(), new Date(), false);
  return (
    <div className={`${WRAP} pt-7 text-center lg:pt-3`}>
      <h1 className="text-[2.3125rem] leading-[1.3] max-[768px]:leading-[1.44] font-semibold tracking-[-0.035em] lg:text-[clamp(34px,4.1vw,58px)] min-[768px]:max-[1101px]:leading-[1.55]! lg:leading-[1.16]">
        <span className="block">
          {t("landing.find")}{" "}
          <Chip className={CHIP}>
            <StatusDot tone="late" />
            <span>
              <b className="max-lg:hidden">{LATE_BOAT} · </b>
              {t("room.overdue")}
            </span>
          </Chip>{" "}
          {t("landing.boat")}
        </span>
        <span className="block">
          {t("landing.whileThere")}{" "}
          <Chip className={CHIP}>
            <Clock aria-hidden="true" className="size-[1.5em]" />
            <LiveClock first={time} />
          </Chip>{" "}
          {t("landing.stillTime")}
        </span>
      </h1>
      <p className="text-grey mx-auto mt-5 max-w-[640px] text-base text-balance lg:mt-3 lg:text-[1rem]">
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
      <div className="bg-sea-art rounded-art relative isolate mt-9 overflow-hidden p-2.5 pb-3 max-lg:-mx-2 lg:mt-[22px] lg:p-5 lg:pb-4">
        {/* a real image, so the browser finds it early; phones get the smaller file */}
        <picture>
          <source media="(max-width: 899px)" srcSet="/art/art-small.webp" />
          <img
            src="/art/art.webp"
            alt=""
            fetchPriority="high"
            className="absolute inset-0 -z-10 size-full object-cover"
          />
        </picture>
        <div className="lg:mx-6">
          <HeroWindow />
        </div>
        <p className="mt-3 text-right text-xs text-white [text-shadow:0_1px_3px_var(--color-credit-shadow-a80)] max-lg:text-center">
          {t("landing.artCredit")}
        </p>
      </div>
    </div>
  );
}
