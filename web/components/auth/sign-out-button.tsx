"use client";

import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { leaveDemo } from "@/lib/auth/demo-actions";
import { forgetThisPhone } from "@/lib/phone/push-store";
import { browserClient } from "@/lib/supabase/client";

export function SignOutButton() {
  const t = useTranslations("common");
  const router = useRouter();
  return (
    <Button
      size="small"
      onClick={async () => {
        // while still signed in: the next person on this phone must not get these alerts
        await forgetThisPhone();
        // this device only, so signing out on one phone leaves the others signed in
        await browserClient().auth.signOut({ scope: "local" });
        router.replace("/signin");
        router.refresh();
      }}
    >
      {t("signOut")}
    </Button>
  );
}

export function LeaveDemoButton() {
  const t = useTranslations("room");
  return (
    <form action={leaveDemo}>
      {/* an icon alone on a phone, where the top bar has no room for the words */}
      <Button type="submit" size="small" className="max-sm:size-11 max-sm:px-0">
        <LogOut aria-hidden="true" className="size-5 sm:hidden" />
        <span className="max-sm:sr-only">{t("leave")}</span>
      </Button>
    </form>
  );
}
