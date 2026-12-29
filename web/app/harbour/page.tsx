import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { LeaveDemoButton, SignOutButton } from "@/components/auth/sign-out-button";
import { HarbourBoard } from "@/components/harbour/harbour-board";
import { LanguageSwitch } from "@/components/i18n/language-switch";
import { DemoBadge } from "@/components/ui/badge";
import { TopBar } from "@/components/ui/top-bar";
import { requireRole } from "@/lib/auth/account";
import { loadHarbour } from "@/lib/harbour/data";
import { DEMO_HARBOUR, demoBoard } from "@/lib/harbour/demo";
import { serverClock } from "@/lib/phone/server-clock";

export const metadata: Metadata = { title: "Harbour · SamudraRaksha" };

export default async function HarbourPage() {
  const account = await requireRole("harbour_officer");
  const t = await getTranslations();
  const now = serverClock();
  // the demo's boats are made up here and never touch the database
  const harbour = account.demo
    ? { name: DEMO_HARBOUR, boats: demoBoard(now) }
    : await loadHarbour(account.id, now);
  return (
    <>
      <TopBar
        title={harbour ? t("harbour.title", { harbour: harbour.name }) : t("screens.harbour")}
      >
        {account.demo ? (
          <>
            <DemoBadge label={t("common.demo")} />
            <LeaveDemoButton />
          </>
        ) : (
          <>
            <span className="text-grey max-sm:sr-only">{account.name}</span>
            <SignOutButton />
          </>
        )}
      </TopBar>
      <main className="mx-auto w-full max-w-5xl p-4 sm:p-6">
        {harbour ? (
          <>
            <p className="text-grey text-small xl:hidden">
              {t("harbour.title", { harbour: harbour.name })}
            </p>
            <h2 className="mb-4 text-title font-semibold">{t("harbour.today")}</h2>
            <HarbourBoard boats={harbour.boats} now={now} demo={account.demo} />
            <p className="text-grey mt-4 text-caption">
              {t("harbour.only", { harbour: harbour.name })}{" "}
              {account.demo ? t("harbour.demoData") : t("harbour.readOnly")}
            </p>
          </>
        ) : (
          <p className="text-grey">{t("harbour.noHarbour")}</p>
        )}
        <div className="mt-6 justify-self-start">
          <LanguageSwitch />
        </div>
      </main>
    </>
  );
}
