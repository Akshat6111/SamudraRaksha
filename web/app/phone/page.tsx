import type { Viewport } from "next";
import { getTranslations } from "next-intl/server";

import { LeaveDemoButton, SignOutButton } from "@/components/auth/sign-out-button";
import { DemoFamily } from "@/components/phone/demo/demo-family";
import { DemoFisher } from "@/components/phone/demo/demo-fisher";
import { RealFamily } from "@/components/phone/real/real-family";
import { RealFisher } from "@/components/phone/real/real-fisher";
import { DemoBadge } from "@/components/ui/badge";
import { requireRole } from "@/lib/auth/account";
import { serverClock } from "@/lib/phone/server-clock";

export const viewport: Viewport = { viewportFit: "cover" };

export default async function PhonePage() {
  const account = await requireRole("fisher", "family");
  // demo and real never share a screen: a demo visitor gets components that reach no server
  if (!account.demo) {
    const signOut = <SignOutButton />;
    return account.role === "fisher" ? (
      <RealFisher userId={account.id} name={account.name} start={serverClock()} account={signOut} />
    ) : (
      <RealFamily start={serverClock()} account={signOut} />
    );
  }
  const t = await getTranslations("common");
  const controls = (
    <>
      <span className="rounded-full bg-white">
        <DemoBadge label={t("demo")} />
      </span>
      <LeaveDemoButton />
    </>
  );
  const Screen = account.role === "fisher" ? DemoFisher : DemoFamily;
  return <Screen start={serverClock()} account={controls} />;
}
