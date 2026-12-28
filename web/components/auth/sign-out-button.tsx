"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { browserClient } from "@/lib/supabase/client";

export function SignOutButton() {
  const t = useTranslations("common");
  const router = useRouter();
  return (
    <Button
      size="small"
      onClick={async () => {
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
