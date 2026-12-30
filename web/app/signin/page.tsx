import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { WakeUp } from "@/components/api/wake-up";
import { SignInForm } from "@/components/auth/sign-in-form";
import { TryAs } from "@/components/auth/try-as";
import { LanguageSwitch } from "@/components/i18n/language-switch";
import { Brand } from "@/components/ui/brand";
import { Sheet } from "@/components/ui/card";
import { getAccount } from "@/lib/auth/account";

export const metadata: Metadata = { title: "Sign in · SamudraRaksha" };

export default async function SignInPage() {
  const account = await getAccount();
  // a demo visitor stays here to pick another role or to sign in for real
  if (account && !account.demo) redirect("/home");
  const t = await getTranslations();
  return (
    <main className="bg-wash grid min-h-dvh place-items-center max-sm:block max-sm:bg-white">
      {/* officers go on to the control room, which needs the drift server */}
      <WakeUp />
      <Sheet className="my-4 w-[min(420px,calc(100%-32px))] max-sm:m-0 max-sm:w-full max-sm:rounded-none max-sm:shadow-none">
        <div
          aria-hidden="true"
          className="bg-sea-shallow h-32 bg-[url(/art/art-small.webp)] bg-cover bg-center max-sm:h-[150px]"
        />
        <div className="px-8 py-6 max-sm:px-6">
          <Brand />
          <h1 className="mt-4 mb-3.5 text-title font-semibold tracking-tight">
            {t("signin.title")}
          </h1>
          <SignInForm />
          <Link
            href="/demo"
            className="text-accent-deep my-3 block text-center font-bold touch:leading-11"
          >
            {t("common.tryDemo")}
          </Link>
          <TryAs />
          <LanguageSwitch className="mt-2 text-center" />
        </div>
      </Sheet>
    </main>
  );
}
