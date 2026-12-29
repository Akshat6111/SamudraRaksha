import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { AdminTables } from "@/components/admin/admin-tables";
import { LeaveDemoButton, SignOutButton } from "@/components/auth/sign-out-button";
import { LanguageSwitch } from "@/components/i18n/language-switch";
import { DemoBadge } from "@/components/ui/badge";
import { TopBar } from "@/components/ui/top-bar";
import { requireRole } from "@/lib/auth/account";

export const metadata: Metadata = { title: "Admin · SamudraRaksha" };

export default async function AdminPage() {
  const account = await requireRole("admin");
  const t = await getTranslations();
  return (
    <>
      <TopBar title={t("screens.admin")}>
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
        {/* real and made-up accounts never share a screen; the live rules are not applied yet */}
        {account.demo ? (
          <AdminTables />
        ) : (
          <>
            <h2 className="mb-2 text-title font-semibold">{t("screens.admin")}</h2>
            <p className="text-grey max-w-prose">{t("admin.notOn")}</p>
          </>
        )}
        <div className="mt-6 justify-self-start">
          <LanguageSwitch />
        </div>
      </main>
    </>
  );
}
