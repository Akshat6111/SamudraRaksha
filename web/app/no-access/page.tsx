import { getTranslations } from "next-intl/server";

import { SignOutButton } from "@/components/auth/sign-out-button";
import { Brand } from "@/components/ui/brand";
import { requireRole } from "@/lib/auth/account";

export default async function NoAccessPage() {
  const account = await requireRole("public");
  const t = await getTranslations("common");
  return (
    <main className="mx-auto grid max-w-md justify-items-start gap-4 p-6">
      <Brand />
      <p>{t(!account.demo && account.disabled ? "accountDisabled" : "noScreen")}</p>
      <SignOutButton />
    </main>
  );
}
