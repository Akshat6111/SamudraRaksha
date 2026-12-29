import { getTranslations } from "next-intl/server";

import { Brand } from "@/components/ui/brand";
import { ButtonLink } from "@/components/ui/button";

import { SectionMenu } from "./section-menu";
import { WRAP } from "./layout";

export async function SiteHeader() {
  const t = await getTranslations();
  const links: [string, string][] = [
    ["#ai", t("landing.navAi")],
    ["#how", t("landing.navHow")],
    ["#proof", t("landing.navProof")],
    ["#data", t("landing.navData")],
  ];
  return (
    <div data-topbar className="sticky top-0 z-20 border-b border-transparent bg-white">
      <header
        className={`${WRAP} flex h-16 items-center justify-between gap-3 lg:grid lg:grid-cols-[1fr_auto_1fr]`}
      >
        <Brand className="text-lead justify-self-start" />
        <nav aria-label={t("landing.sections")} className="flex gap-7 max-lg:hidden">
          {links.map(([href, text]) => (
            <a key={href} href={href} className="text-soft hover:text-ink py-2">
              {text}
            </a>
          ))}
        </nav>
        <ButtonLink
          href="/signin"
          variant="dark"
          size="small"
          className="justify-self-end whitespace-nowrap max-lg:mr-2 max-lg:ml-auto"
        >
          {t("common.signIn")}
        </ButtonLink>
        <SectionMenu label={t("landing.sections")} links={links} />
      </header>
    </div>
  );
}
