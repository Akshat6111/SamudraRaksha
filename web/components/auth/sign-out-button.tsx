"use client";

import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { leaveDemo } from "@/lib/auth/demo-actions";
import { forgetTeamPage } from "@/lib/offline/saved-page";
import { forgetThisPhone } from "@/lib/phone/push-store";
import { browserClient } from "@/lib/supabase/client";
import { forgetZone } from "@/lib/team/store";

export function SignOutButton({
  warning,
}: {
  /** asked first, when signing out would leave something undone */
  warning?: { title: string; text: string; cancel: string };
}) {
  const t = useTranslations("common");
  const router = useRouter();
  const [asking, setAsking] = useState(false);

  async function signOut() {
    // while still signed in: the next person on this phone must not get these alerts
    await forgetThisPhone();
    // this device only, so signing out on one phone leaves the others signed in
    const { error } = await browserClient().auth.signOut({ scope: "local" });
    // nor see this person's zone; reports not yet sent stay on the phone for them
    if (!error) await Promise.all([forgetZone(), forgetTeamPage()]).catch(() => {});
    router.replace("/signin");
    router.refresh();
  }

  return (
    <>
      <Button size="small" onClick={() => (warning ? setAsking(true) : void signOut())}>
        {t("signOut")}
      </Button>
      {warning && (
        <ConfirmDialog
          open={asking}
          title={warning.title}
          cancelLabel={warning.cancel}
          confirmLabel={t("signOut")}
          onClose={(confirmed) => {
            setAsking(false);
            if (confirmed) void signOut();
          }}
        >
          {warning.text}
        </ConfirmDialog>
      )}
    </>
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
